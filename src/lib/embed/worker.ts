import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, pg, schema } from "@/lib/db/client";
import { callEmbeddings, ensureVectorIndex, getActiveEmbeddingModel, sha, type EmbedSourceType } from "@/lib/embed/index";

type Job = { id: number; source_type: string; source_id: string; model_id: number | null; attempts: number };

const MAX_ATTEMPTS = 5;
const BATCH = 128;
const indexed = new Set<number>();

/** Kaynağın embedding'e gidecek metnini kurar. Kaynak yoksa null. */
export async function buildSourceText(type: string, id: string): Promise<string | null> {
  const n = Number(id);
  switch (type) {
    case "message": {
      const [r] = await db.select({ t: schema.messages.text }).from(schema.messages).where(eq(schema.messages.id, id));
      return r?.t?.trim() ? r.t : null;
    }
    case "incident": {
      const [r] = await db.select().from(schema.incidents).where(eq(schema.incidents.id, n));
      if (!r) return null;
      return [r.title, `Belirti: ${r.symptom}`, r.module && `Modül: ${r.module}`, r.errorCode && `Hata kodu: ${r.errorCode}`,
        r.rootCause && `Kök neden: ${r.rootCause}`, r.resolution && `Çözüm: ${r.resolution}`].filter(Boolean).join("\n");
    }
    case "fact": {
      const [r] = await db.select().from(schema.facts).where(eq(schema.facts.id, n));
      return r ? `${r.subject}: ${r.content}` : null;
    }
    case "procedure": {
      const [r] = await db.select().from(schema.procedures).where(eq(schema.procedures.id, n));
      if (!r) return null;
      return [r.title, `Ne zaman: ${r.trigger}`, ...r.steps.map((s) => `${s.n}. ${s.action}`)].join("\n");
    }
    case "kb_chunk": {
      const [r] = await db.select().from(schema.kbChunks).where(eq(schema.kbChunks.id, n));
      return r ? [r.section, r.content].filter(Boolean).join("\n") : null;
    }
    case "schema_table": {
      const [r] = await db.select({ card: schema.schemaTables.card }).from(schema.schemaTables).where(eq(schema.schemaTables.id, n));
      return r?.card?.trim() ? r.card : null;
    }
    case "conversation_summary": {
      const [r] = await db.select({ s: schema.conversations.summary }).from(schema.conversations).where(eq(schema.conversations.id, id));
      return r?.s?.trim() ? r.s : null;
    }
  }
  return null;
}

async function getModel(modelId: number) {
  const [r] = await db.select({ model: schema.embeddingModels, provider: schema.embeddingProviders })
    .from(schema.embeddingModels)
    .innerJoin(schema.embeddingProviders, eq(schema.embeddingModels.providerId, schema.embeddingProviders.id))
    .where(eq(schema.embeddingModels.id, modelId));
  return r ?? null;
}

/** Kuyruktan en fazla `limit` iş alır ve işler. İşlenen (başarılı/atlanan) iş sayısını döner. */
export async function processEmbeddingJobs(limit = 64): Promise<number> {
  const active = await getActiveEmbeddingModel();
  let done = 0;
  await pg.begin(async (tx) => {
    const jobs = (await tx`
      SELECT id, source_type, source_id, model_id, attempts FROM embedding_jobs
      WHERE attempts < ${MAX_ATTEMPTS} AND (model_id IS NOT NULL OR ${!!active}::boolean)
      ORDER BY id LIMIT ${limit} FOR UPDATE SKIP LOCKED`) as unknown as Job[];
    if (!jobs.length) return;

    const byModel = new Map<number, Job[]>();
    for (const j of jobs) {
      const mid = j.model_id ?? active!.model.id;
      byModel.set(mid, [...(byModel.get(mid) ?? []), j]);
    }

    for (const [modelId, list] of byModel) {
      const m = modelId === active?.model.id ? active : await getModel(modelId);
      if (!m) { await tx`DELETE FROM embedding_jobs WHERE id = ANY(${list.map((j) => j.id)})`; continue; }
      if (!indexed.has(modelId)) {
        if (!m.model.indexReady) await ensureVectorIndex(modelId, m.model.dimensions);
        indexed.add(modelId);
      }

      // Metinleri kur, değişmeyenleri atla
      const todo: Array<{ job: Job; text: string; hash: string }> = [];
      const drop: number[] = [];
      for (const j of list) {
        const text = await buildSourceText(j.source_type, j.source_id);
        if (!text) { drop.push(j.id); continue; }
        const hash = sha(text);
        const [ex] = await db.select({ h: schema.embeddings.contentHash }).from(schema.embeddings).where(and(
          eq(schema.embeddings.sourceType, j.source_type), eq(schema.embeddings.sourceId, j.source_id), eq(schema.embeddings.modelId, modelId)));
        if (ex?.h === hash) { drop.push(j.id); continue; }
        todo.push({ job: j, text: text.slice(0, 16000), hash });
      }
      if (drop.length) { await tx`DELETE FROM embedding_jobs WHERE id = ANY(${drop})`; done += drop.length; }

      for (let i = 0; i < todo.length; i += BATCH) {
        const chunk = todo.slice(i, i + BATCH);
        try {
          const vecs = await callEmbeddings(m.provider, m.model.modelName, m.model.dimensions, chunk.map((c) => c.text), "document");
          for (let k = 0; k < chunk.length; k++) {
            const c = chunk[k];
            await db.insert(schema.embeddings)
              .values({ sourceType: c.job.source_type, sourceId: c.job.source_id, modelId, contentHash: c.hash, vec: vecs[k] })
              .onConflictDoUpdate({
                target: [schema.embeddings.sourceType, schema.embeddings.sourceId, schema.embeddings.modelId],
                set: { contentHash: c.hash, vec: vecs[k], createdAt: new Date() },
              });
          }
          await tx`DELETE FROM embedding_jobs WHERE id = ANY(${chunk.map((c) => c.job.id)})`;
          done += chunk.length;
        } catch (e) {
          const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
          await tx`UPDATE embedding_jobs SET attempts = attempts + 1, last_error = ${msg} WHERE id = ANY(${chunk.map((c) => c.job.id)})`;
          console.error("[embed-worker]", msg);
        }
      }
    }
  });
  return done;
}

/** Tüm kaynakları verilen model için kuyruğa ekler (model değişimi / yeniden vektörleme). */
export async function reembedAll(modelId: number): Promise<void> {
  const q = (type: EmbedSourceType, select: string) => pg.unsafe(
    `INSERT INTO embedding_jobs (source_type, source_id, model_id)
     SELECT '${type}', x.id::text, ${Number(modelId)} FROM (${select}) x
     ON CONFLICT (source_type, source_id, model_id) DO UPDATE SET attempts = 0, last_error = NULL`);
  await q("message", "SELECT id FROM messages WHERE text <> ''");
  await q("incident", "SELECT id FROM incidents WHERE invalidated = false");
  await q("fact", "SELECT id FROM facts WHERE invalidated = false");
  await q("procedure", "SELECT id FROM procedures WHERE invalidated = false");
  await q("kb_chunk", "SELECT id FROM kb_chunks");
  await q("schema_table", "SELECT id FROM schema_tables WHERE card <> ''");
  await q("conversation_summary", "SELECT id FROM conversations WHERE summary IS NOT NULL AND summary <> ''");
}

/** Kuyrukta bekleyen iş sayısı (arayüz durumu için). */
export async function pendingEmbeddingJobs(): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.embeddingJobs)
    .where(sql`${schema.embeddingJobs.attempts} < ${MAX_ATTEMPTS}`);
  return r?.n ?? 0;
}

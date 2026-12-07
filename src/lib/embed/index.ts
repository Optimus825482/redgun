import "server-only";
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, pg, schema } from "@/lib/db/client";
import { decrypt } from "@/lib/security/crypto";

export type EmbedSourceType =
  | "message" | "incident" | "fact" | "procedure" | "kb_chunk" | "schema_table" | "conversation_summary";

type EmbModel = typeof schema.embeddingModels.$inferSelect;
type EmbProvider = typeof schema.embeddingProviders.$inferSelect;

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Voyage (veya OpenAI-uyumlu /embeddings) çağrısı. input_type: 'query' | 'document'. */
export async function callEmbeddings(
  p: Pick<EmbProvider, "kind" | "baseUrl" | "apiKeyEnc">, modelName: string, dimensions: number,
  inputs: string[], inputType: "query" | "document", plainKey?: string,
): Promise<number[][]> {
  const key = plainKey ?? decrypt(p.apiKeyEnc);
  const body: Record<string, unknown> = { model: modelName, input: inputs };
  if (p.kind === "voyage") { body.input_type = inputType; body.output_dimension = dimensions; }
  else body.dimensions = dimensions;
  const res = await fetch(`${p.baseUrl.replace(/\/+$/, "")}/embeddings`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Embedding hatası ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = (await res.json()) as { data: Array<{ embedding: number[]; index: number }> };
  return j.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
}

/** Aktif embed modeli + sağlayıcısı (yoksa null → sistem yalnızca tam metin aramayla çalışır). */
export async function getActiveEmbeddingModel(): Promise<{ model: EmbModel; provider: EmbProvider } | null> {
  const [r] = await db.select({ model: schema.embeddingModels, provider: schema.embeddingProviders })
    .from(schema.embeddingModels)
    .innerJoin(schema.embeddingProviders, eq(schema.embeddingModels.providerId, schema.embeddingProviders.id))
    .where(and(eq(schema.embeddingModels.active, true), eq(schema.embeddingModels.kind, "embed")))
    .limit(1);
  return r ?? null;
}

export async function embedQuery(text: string): Promise<{ modelId: number; vec: number[] } | null> {
  const a = await getActiveEmbeddingModel();
  if (!a) return null;
  try {
    const [vec] = await callEmbeddings(a.provider, a.model.modelName, a.model.dimensions, [text.slice(0, 8000)], "query");
    return { modelId: a.model.id, vec };
  } catch (e) {
    console.error("[embedQuery]", e);
    return null;
  }
}

/** Kaynağı aktif model için embedding kuyruğuna ekler (asenkron işlenir: processEmbeddingJobs). */
export async function enqueueEmbedding(sourceType: EmbedSourceType, sourceId: string | number, modelId?: number) {
  await db.insert(schema.embeddingJobs)
    .values({ sourceType, sourceId: String(sourceId), modelId: modelId ?? null })
    .onConflictDoNothing();
}

/** Model için kısmi HNSW indeksi (yoksa) oluşturur. */
export async function ensureVectorIndex(modelId: number, dimensions: number) {
  await pg.unsafe(
    `CREATE INDEX IF NOT EXISTS emb_m${modelId}_hnsw ON embeddings USING hnsw ((vec::vector(${dimensions})) vector_cosine_ops) WHERE model_id = ${modelId}`,
  );
  await db.update(schema.embeddingModels).set({ indexReady: true }).where(eq(schema.embeddingModels.id, modelId));
}

/** Vektör benzerlik araması: [{sourceId, score}] (score = 1 - cosine distance). */
export async function vectorSearch(
  sourceType: EmbedSourceType, q: { modelId: number; vec: number[] }, k = 10,
): Promise<Array<{ sourceId: string; score: number }>> {
  const [m] = await db.select().from(schema.embeddingModels).where(eq(schema.embeddingModels.id, q.modelId));
  if (!m) return [];
  const dim = m.dimensions;
  const lit = `[${q.vec.join(",")}]`;
  const rows = await db.execute(sql`
    SELECT source_id, 1 - ((vec::vector(${sql.raw(String(dim))})) <=> ${lit}::vector(${sql.raw(String(dim))})) AS score
    FROM embeddings
    WHERE model_id = ${q.modelId} AND source_type = ${sourceType}
    ORDER BY (vec::vector(${sql.raw(String(dim))})) <=> ${lit}::vector(${sql.raw(String(dim))})
    LIMIT ${k}`);
  return (rows as unknown as Array<{ source_id: string; score: number }>).map((r) => ({ sourceId: r.source_id, score: Number(r.score) }));
}

/** Reciprocal Rank Fusion: birden fazla sıralı listeyi birleştirir. */
export function rrf<T extends string>(lists: T[][], k = 60): Array<{ id: T; score: number }> {
  const m = new Map<T, number>();
  for (const l of lists) l.forEach((id, i) => m.set(id, (m.get(id) ?? 0) + 1 / (k + i + 1)));
  return [...m.entries()].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
}

import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { generateText, Output } from "ai";
import { z } from "zod";
import { db, schema } from "@/lib/db/client";
import { enqueueEmbedding } from "@/lib/embed";
import { getModelForRole } from "@/lib/ai/registry";
import type { IncidentDraft } from "@/lib/ai/contracts";

const draftSchema = z.object({
  title: z.string().describe("Kısa arıza başlığı"),
  symptom: z.string().describe("Belirti: kullanıcı ne gördü, hangi ekranda"),
  module: z.string().nullable().describe("Karmed modülü (Eczane, LBYS, C4, Ameliyathane...) veya null"),
  errorCode: z.string().nullable().describe("Hata kodu/mesajı (ör. -7, ORA-00060) veya null"),
  tables: z.array(z.string()).describe("İlgili Oracle tablo adları (BÜYÜK HARF)"),
  rootCause: z.string().nullable(),
  resolution: z.string().nullable().describe("Çözüm adımları"),
  outcome: z.enum(["solved", "partial", "unsolved"]),
  sqls: z.array(z.object({ title: z.string(), sql: z.string() })).describe("Sohbette kullanılan SELECT sorguları"),
});

type IncRow = typeof schema.incidents.$inferSelect;
export function toDraft(r: IncRow): IncidentDraft {
  return {
    id: r.id, title: r.title, symptom: r.symptom, module: r.module, errorCode: r.errorCode, tables: r.tables,
    rootCause: r.rootCause, resolution: r.resolution, outcome: r.outcome as IncidentDraft["outcome"],
  };
}

async function fastModel() {
  const m = await getModelForRole("fast");
  if (!m) throw new Error("Hızlı model atanmamış. Ayarlar → LLM Sağlayıcıları'ndan model ekleyip 'Ana sohbet' rolüne atayın.");
  return m;
}

/** Sohbetten yapılandırılmış arıza taslağı çıkarır ve status='draft' olarak kaydeder. */
export async function draftIncident(conversationId: string): Promise<IncidentDraft> {
  const msgs = await db.select({ role: schema.messages.role, text: schema.messages.text }).from(schema.messages)
    .where(eq(schema.messages.conversationId, conversationId)).orderBy(asc(schema.messages.seq));
  const transcript = msgs.slice(-40).map((m) => `${m.role === "user" ? "Tamer" : "Asistan"}: ${m.text.slice(0, 2000)}`).join("\n\n").slice(-40000);
  const [conv] = await db.select({ summary: schema.conversations.summary }).from(schema.conversations).where(eq(schema.conversations.id, conversationId));
  const fast = await fastModel();
  const { output } = await generateText({
    model: fast.model,
    temperature: 0.1,
    output: Output.object({ schema: draftSchema }),
    instructions: "Karmed HBYS destek sohbetinden bir arıza kaydı çıkar. Yalnızca sohbette geçen bilgileri kullan, uydurma. Bilinmeyen alanlar null. Türkçe yaz. Hasta kişisel verisi (ad, TCKN, telefon) yazma.",
    prompt: `${conv?.summary ? `ÖNCEKİ ÖZET:\n${conv.summary}\n\n` : ""}SOHBET:\n${transcript}`,
  });
  const [row] = await db.insert(schema.incidents).values({
    conversationId, title: output.title, symptom: output.symptom, module: output.module, errorCode: output.errorCode,
    tables: output.tables.map((t) => t.toUpperCase()), rootCause: output.rootCause, resolution: output.resolution,
    outcome: output.outcome, sqls: output.sqls, status: "draft",
  }).returning();
  return toDraft(row);
}

export type IncidentPatch = Partial<Omit<IncidentDraft, "id">>;

const learnSchema = z.object({
  facts: z.array(z.object({ subject: z.string(), content: z.string() })).describe("Genellenebilir, kalıcı bilgiler (en fazla 5)"),
  procedure: z.object({
    title: z.string(), trigger: z.string().describe("Bu prosedür ne zaman uygulanır"),
    steps: z.array(z.object({ action: z.string(), sql: z.string().nullable(), expect: z.string().nullable() })),
  }).nullable(),
});

/** Taslağı onaylar; çözüldüyse L3 gerçekler + L4 prosedür adayı (verified=false) çıkarır. */
export async function confirmIncident(id: number, patch: IncidentPatch = {}): Promise<IncidentDraft | null> {
  const set: Partial<IncRow> = { status: "confirmed", updatedAt: new Date() };
  for (const k of ["title", "symptom", "module", "errorCode", "tables", "rootCause", "resolution", "outcome"] as const) {
    if (patch[k] !== undefined) (set as Record<string, unknown>)[k] = patch[k];
  }
  const [row] = await db.update(schema.incidents).set(set).where(eq(schema.incidents.id, id)).returning();
  if (!row) return null;
  await enqueueEmbedding("incident", id);
  if (row.outcome === "solved") {
    try { await learnFromIncident(row); } catch (e) { console.error("[confirmIncident.learn]", e instanceof Error ? e.message : e); }
  }
  return toDraft(row);
}

async function learnFromIncident(r: IncRow) {
  const fast = await getModelForRole("fast");
  if (!fast) return;
  const { output } = await generateText({
    model: fast.model,
    temperature: 0.1,
    output: Output.object({ schema: learnSchema }),
    instructions: "Onaylanmış bir Karmed arıza kaydından (1) tekrar kullanılabilir, genel gerçekleri ve (2) bir çözüm prosedürü çıkar. Yalnızca kayıttaki bilgiye dayan. Türkçe. Hasta verisi yok. SQL yalnızca SELECT olabilir.",
    prompt: JSON.stringify({
      baslik: r.title, belirti: r.symptom, modul: r.module, hataKodu: r.errorCode, tablolar: r.tables,
      kokNeden: r.rootCause, cozum: r.resolution, sqller: r.sqls,
    }),
  });
  for (const f of output.facts.slice(0, 5)) await upsertFact(f.subject, f.content, `incident:${r.id}`);
  if (output.procedure && output.procedure.steps.length) {
    const [p] = await db.insert(schema.procedures).values({
      title: output.procedure.title, trigger: output.procedure.trigger, module: r.module, verified: false, sourceIncidentId: r.id,
      steps: output.procedure.steps.map((s, i) => ({ n: i + 1, action: s.action, sql: s.sql ?? undefined, expect: s.expect ?? undefined })),
    }).returning({ id: schema.procedures.id });
    await enqueueEmbedding("procedure", p.id);
  }
}

/** Aynı konu+içerik tekrar görülürse seenCount/confidence artar; yoksa eklenir. */
export async function upsertFact(subject: string, content: string, source: string) {
  const norm = (s: string) => s.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();
  const [ex] = await db.select().from(schema.facts).where(and(
    eq(schema.facts.invalidated, false),
    sql`lower(${schema.facts.subject}) = ${norm(subject)}`,
    sql`regexp_replace(lower(${schema.facts.content}), '\\s+', ' ', 'g') = ${norm(content)}`,
  )).limit(1);
  if (ex) {
    await db.update(schema.facts).set({
      seenCount: ex.seenCount + 1, confidence: Math.min(0.99, ex.confidence + 0.1), updatedAt: new Date(),
    }).where(eq(schema.facts.id, ex.id));
    return ex.id;
  }
  const [f] = await db.insert(schema.facts).values({ subject: subject.trim(), content: content.trim(), source }).returning({ id: schema.facts.id });
  await enqueueEmbedding("fact", f.id);
  return f.id;
}

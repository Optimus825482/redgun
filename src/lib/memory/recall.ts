import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { embedQuery, rrf, vectorSearch, type EmbedSourceType } from "@/lib/embed";
import type { RecallHit } from "@/lib/ai/contracts";
import { decayScore, fillBudget, toOrTsQuery } from "@/lib/memory/score";

type Q = { text: string; tsq: string | null; vec: { modelId: number; vec: number[] } | null };
type Row = Record<string, unknown>;

const LIMITS = { incident: 5, procedure: 3, fact: 6, summary: 3, message: 6 } as const;
const day = (d: unknown) => new Date(d as string).toISOString().slice(0, 10);
const clip = (s: unknown, n: number) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + "…" : t; };

async function rows(q: ReturnType<typeof sql>): Promise<Row[]> {
  return (await db.execute(q)) as unknown as Row[];
}

/** FTS + vektör listelerini RRF ile birleştirir; id → skor. */
async function hybrid(type: EmbedSourceType, q: Q, ftsIds: string[], extra: string[][] = []): Promise<Map<string, number>> {
  const vec = q.vec ? (await vectorSearch(type, q.vec, 20)).map((r) => r.sourceId) : [];
  return new Map(rrf([ftsIds, vec, ...extra].filter((l) => l.length)).map((r) => [r.id, r.score]));
}

async function ftsIds(table: string, q: Q, where: string, k = 20, tsvExpr = "tsv"): Promise<string[]> {
  if (!q.tsq) return [];
  const r = await rows(sql`SELECT id::text AS id FROM ${sql.raw(table)}
    WHERE ${sql.raw(where)} AND ${sql.raw(tsvExpr)} @@ to_tsquery('turkish', ${q.tsq})
    ORDER BY ts_rank(${sql.raw(tsvExpr)}, to_tsquery('turkish', ${q.tsq})) DESC LIMIT ${k}`);
  return r.map((x) => String(x.id));
}

function rank<T extends Row>(items: T[], scores: Map<string, number>, mult: (r: T) => number, dateKey: string, now: Date) {
  return items
    .map((r) => ({ r, score: decayScore((scores.get(String(r.id)) ?? 0) * mult(r), r[dateKey] as string, now) }))
    .sort((a, b) => b.score - a.score);
}

async function fetchByIds(table: string, ids: string[], cols = "*", idCast = "text"): Promise<Row[]> {
  if (!ids.length) return [];
  return rows(sql`SELECT ${sql.raw(cols)} FROM ${sql.raw(table)} WHERE id::${sql.raw(idCast)} IN ${ids}`);
}

export async function searchIncidents(query: string, k: number = LIMITS.incident, preQ?: Q, now = new Date()): Promise<RecallHit[]> {
  const q = preQ ?? await makeQ(query);
  const fts = await ftsIds("incidents", q, "invalidated = false");
  const code = await rows(sql`SELECT id::text AS id FROM incidents WHERE invalidated = false AND error_code IS NOT NULL
    AND length(error_code) >= 2 AND strpos(lower(${query}), lower(error_code)) > 0 ORDER BY occurred_at DESC LIMIT 10`);
  const codeIds = new Set(code.map((x) => String(x.id)));
  const scores = await hybrid("incident", q, fts, [[...codeIds]]);
  const items = (await fetchByIds("incidents", [...scores.keys()])).filter((r) => r.invalidated === false);
  return rank(items, scores, (r) => (r.status === "confirmed" ? 1.3 : 0.8) * (codeIds.has(String(r.id)) ? 2 : 1), "occurred_at", now)
    .slice(0, k)
    .map(({ r, score }) => ({
      kind: "incident" as const, id: String(r.id), title: String(r.title), date: new Date(r.occurred_at as string).toISOString(), score,
      snippet: clip([`Belirti: ${r.symptom}`, r.module && `Modül: ${r.module}`, r.error_code && `Kod: ${r.error_code}`,
        r.root_cause && `Kök neden: ${r.root_cause}`, r.resolution && `Çözüm: ${r.resolution}`,
        r.status === "draft" && "(taslak, onaylanmamış)"].filter(Boolean).join(" · "), 700),
    }));
}

async function searchProcedures(q: Q, now: Date): Promise<RecallHit[]> {
  const scores = await hybrid("procedure", q, await ftsIds("procedures", q, "invalidated = false"));
  const items = (await fetchByIds("procedures", [...scores.keys()])).filter((r) => r.invalidated === false);
  return rank(items, scores, (r) => (r.verified ? 1.2 : 0.9), "updated_at", now).slice(0, LIMITS.procedure).map(({ r, score }) => ({
    kind: "procedure" as const, id: String(r.id), title: String(r.title), date: new Date(r.updated_at as string).toISOString(), score,
    snippet: clip(`Ne zaman: ${r.trigger} · ${(r.steps as Array<{ n: number; action: string }>).map((s) => `${s.n}) ${s.action}`).join(" ")}${r.verified ? "" : " (doğrulanmamış)"}`, 700),
  }));
}

async function searchFacts(q: Q, now: Date): Promise<RecallHit[]> {
  const scores = await hybrid("fact", q, await ftsIds("facts", q, "invalidated = false"));
  const items = (await fetchByIds("facts", [...scores.keys()])).filter((r) => r.invalidated === false);
  return rank(items, scores, (r) => 0.5 + Number(r.confidence), "updated_at", now).slice(0, LIMITS.fact).map(({ r, score }) => ({
    kind: "fact" as const, id: String(r.id), title: String(r.subject), date: new Date(r.updated_at as string).toISOString(), score,
    snippet: clip(r.content, 400),
  }));
}

async function searchSummaries(q: Q, exclude: string, now: Date): Promise<RecallHit[]> {
  const where = `summary IS NOT NULL AND id <> '${exclude.replace(/'/g, "''")}'`;
  const fts = await ftsIds("conversations", q, where, 10, "to_tsvector('turkish', coalesce(summary,''))");
  const scores = await hybrid("conversation_summary", q, fts);
  const items = (await fetchByIds("conversations", [...scores.keys()])).filter((r) => r.id !== exclude && r.summary);
  return rank(items, scores, () => 1, "updated_at", now).slice(0, LIMITS.summary).map(({ r, score }) => ({
    kind: "summary" as const, id: String(r.id), title: String(r.title), date: new Date(r.updated_at as string).toISOString(), score,
    snippet: clip(r.summary, 800),
  }));
}

async function searchMessages(q: Q, exclude: string, now: Date): Promise<RecallHit[]> {
  const where = `conversation_id <> '${exclude.replace(/'/g, "''")}'`;
  const scores = await hybrid("message", q, await ftsIds("messages", q, where));
  const items = (await fetchByIds("messages", [...scores.keys()], "id, conversation_id, role, text, created_at"))
    .filter((r) => r.conversation_id !== exclude);
  return rank(items, scores, () => 1, "created_at", now).slice(0, LIMITS.message).map(({ r, score }) => ({
    kind: "message" as const, id: String(r.id), title: r.role === "user" ? "Tamer'in mesajı" : "Asistan yanıtı",
    date: new Date(r.created_at as string).toISOString(), score, snippet: clip(r.text, 500),
  }));
}

async function makeQ(text: string): Promise<Q> {
  return { text, tsq: toOrTsQuery(text), vec: text.trim() ? await embedQuery(text) : null };
}

export function hitLabel(h: RecallHit): string {
  const d = day(h.date);
  switch (h.kind) {
    case "incident": return `[Arıza #${h.id}, ${d}]`;
    case "procedure": return `[Hafıza: Prosedür #${h.id}]`;
    case "fact": return `[Hafıza: Bilgi #${h.id}]`;
    case "summary": return `[Hafıza: Sohbet özeti, ${d}]`;
    case "message": return `[Hafıza: Geçmiş mesaj, ${d}]`;
  }
}

/** Plan §5.2: arıza > prosedür > gerçek > sohbet özeti > L0 mesaj; bütçeli bağlam metni. */
export async function recall(query: string, opts: { conversationId?: string; budgetChars?: number } = {}): Promise<{ hits: RecallHit[]; contextText: string }> {
  if (!query.trim()) return { hits: [], contextText: "" };
  const now = new Date();
  const q = await makeQ(query);
  const ex = opts.conversationId ?? "";
  const settle = async (p: Promise<RecallHit[]>) => p.catch((e) => { console.error("[recall]", e instanceof Error ? e.message : e); return [] as RecallHit[]; });
  const groups = await Promise.all([
    settle(searchIncidents(query, LIMITS.incident, q, now)),
    settle(searchProcedures(q, now)),
    settle(searchFacts(q, now)),
    settle(searchSummaries(q, ex, now)),
    settle(searchMessages(q, ex, now)),
  ]);
  const hits = groups.flat();
  const lines = hits.map((h) => `${hitLabel(h)} ${h.title}: ${h.snippet}`);
  const contextText = fillBudget(lines, opts.budgetChars ?? 12000).join("\n");
  return { hits, contextText };
}

import "server-only";
import { pg } from "@/lib/db/client";
import { embedQuery, rrf, vectorSearch } from "@/lib/embed";

export type KbHit = { chunkId: number; documentId: number; documentTitle: string; section: string | null; content: string; score: number };

type Row = { id: number; document_id: number; title: string; section: string | null; content: string };

/** Bilgi tabanı araması: Türkçe tam metin (AND + OR varyantı) + varsa vektör, RRF ile birleştirilir. */
export async function kbSearch(query: string, k = 6): Promise<KbHit[]> {
  const q = query.trim();
  if (!q) return [];
  const n = k * 3;
  const words = [...new Set((q.match(/[\p{L}\p{N}_]+/gu) ?? []).filter((w) => w.length >= 2))].slice(0, 16);

  const [ftsAnd, ftsOr, vec] = await Promise.all([
    pg<Row[]>`
      select c.id, c.document_id, d.title, c.section, c.content
      from kb_chunks c join kb_documents d on d.id = c.document_id, websearch_to_tsquery('turkish', ${q}) tq
      where c.tsv @@ tq order by ts_rank(c.tsv, tq) desc limit ${n}`,
    words.length
      ? pg<Row[]>`
          select c.id, c.document_id, d.title, c.section, c.content
          from kb_chunks c join kb_documents d on d.id = c.document_id,
               to_tsquery('turkish', ${words.map((w) => `${w}:*`).join(" | ")}) tq
          where c.tsv @@ tq order by ts_rank(c.tsv, tq) desc limit ${n}`
      : Promise.resolve([] as Row[]),
    embedQuery(q).then((e) => (e ? vectorSearch("kb_chunk", e, n) : [])).catch(() => []),
  ]);

  const byId = new Map<string, Row>();
  for (const r of [...ftsAnd, ...ftsOr]) byId.set(String(r.id), r);
  const fused = rrf([ftsAnd.map((r) => String(r.id)), ftsOr.map((r) => String(r.id)), vec.map((v) => v.sourceId)]).slice(0, k);

  const missing = fused.map((f) => f.id).filter((id) => !byId.has(id)).map(Number);
  if (missing.length) {
    const rows = await pg<Row[]>`
      select c.id, c.document_id, d.title, c.section, c.content
      from kb_chunks c join kb_documents d on d.id = c.document_id where c.id = any(${missing})`;
    for (const r of rows) byId.set(String(r.id), r);
  }
  return fused.flatMap((f) => {
    const r = byId.get(f.id);
    return r ? [{ chunkId: r.id, documentId: r.document_id, documentTitle: r.title, section: r.section, content: r.content, score: f.score }] : [];
  });
}

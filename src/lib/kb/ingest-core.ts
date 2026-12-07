// KB içe alma çekirdeği: postgres-js örneği alır (Next sunucusu ve scriptler ortak kullanır; "server-only" yok).
import { createHash } from "node:crypto";
import type { Sql } from "postgres";
import { chunkText } from "./chunk.ts";

export type IngestInput = { title: string; module?: string | null; text: string; sourcePath?: string; origin: "seed" | "upload" };

export async function ingestWithSql(sql: Sql, input: IngestInput): Promise<{ documentId: number; chunks: number }> {
  const hash = createHash("sha256").update(input.text).digest("hex");
  const [existing] = await sql<{ id: number; n: number }[]>`
    select d.id, (select count(*)::int from kb_chunks c where c.document_id = d.id) as n
    from kb_documents d where d.sha256 = ${hash}`;
  if (existing) return { documentId: existing.id, chunks: existing.n };

  const chunks = chunkText(input.text);
  return sql.begin(async (tx) => {
    const [doc] = await tx<{ id: number }[]>`
      insert into kb_documents (title, module, source_path, sha256, origin)
      values (${input.title}, ${input.module ?? null}, ${input.sourcePath ?? null}, ${hash}, ${input.origin})
      returning id`;
    if (chunks.length) {
      const rows = await tx<{ id: number }[]>`
        insert into kb_chunks ${tx(chunks.map((c) => ({ document_id: doc.id, ord: c.ord, section: c.section, content: c.content })))}
        returning id`;
      await tx`insert into embedding_jobs ${tx(rows.map((r) => ({ source_type: "kb_chunk", source_id: String(r.id), model_id: null })))}
               on conflict do nothing`;
    }
    return { documentId: doc.id, chunks: chunks.length };
  }) as Promise<{ documentId: number; chunks: number }>;
}

// Bilgi tabanı tohumlama: Karmed kılavuzları + araştırma raporu + SQL kütüphanesi → kb_documents/kb_chunks + embedding kuyruğu.
// Kullanım: npx tsx --env-file=.env.local scripts/ingest-docs.mts   (tekrar çalıştırmak güvenli: sha256 ile atlanır)
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { ingestWithSql } from "../src/lib/kb/ingest-core.ts";
import { getSqlTemplates, SQL_CATEGORIES } from "../src/lib/karmed/sql-library.ts";

const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });

const read = (p: string) => readFileSync(p, "utf8").replace(/^﻿/, "");
const fromMarker = (t: string, marker: string) => { const i = t.indexOf(marker); return i >= 0 ? t.slice(i) : t; };

const guides: Array<{ dir: string; title: string; module: string; marker?: string }> = [
  { dir: "1000", title: "C4 Server Kılavuzu (yılbaşı devri ve hata kodları)", module: "C4" },
  { dir: "1400", title: "Ameliyathane Modülü Kullanıcı Kılavuzu", module: "Ameliyathane", marker: "AMELİYATHANE MODÜLÜ" },
  { dir: "3000", title: "Eczane Modülü Kullanım Kılavuzu", module: "Eczane" },
  { dir: "3100", title: "TMYS Modülü Kullanıcı Kılavuzu", module: "TMYS", marker: "TMYS MODÜLÜ KULLANICI" },
  { dir: "7100", title: "Bordro Modülü Kılavuzu", module: "Bordro" },
  { dir: "7200", title: "İKYS ve PDKS Kılavuzu", module: "İKYS" },
];

const docs: Array<{ title: string; module: string | null; text: string; sourcePath: string }> = guides.map((g) => {
  const p = `docs/karmed-docs/${g.dir}/index.htm.txt`;
  const raw = read(p);
  return { title: g.title, module: g.module, text: g.marker ? fromMarker(raw, g.marker) : raw, sourcePath: p };
});
docs.push({ title: "Karmed HBYS Araştırma Raporu", module: null, text: read("docs/KARMED-ARASTIRMA-RAPORU.md"), sourcePath: "docs/KARMED-ARASTIRMA-RAPORU.md" });

const CAT_TR: Record<string, string> = {
  locks: "Kilitler", slow: "Yavaş sorgular", tablespace: "Tablespace doluluk", stats: "İstatistikler",
  size: "Boyut", waits: "Bekleme olayları", sessions: "Oturumlar",
};
const lib = ["# Oracle 11g Teşhis SQL Kütüphanesi (salt okunur)", ""];
for (const c of SQL_CATEGORIES) {
  lib.push(`## ${CAT_TR[c] ?? c}`, "");
  for (const t of getSqlTemplates(c, "dba")) {
    lib.push(`### ${t.title}`, "", `Yetki: ${t.requires === "any" ? "HBYS kullanıcısı yeterli (all_/user_ görünümleri)" : "SELECT_CATALOG_ROLE veya DBA (v$/dba_ görünümleri)"}`,
      `Açıklama: ${t.explanation}`, "", t.sql, "", `Beklenen: ${t.expect}`, "");
  }
}
docs.push({ title: "Oracle Teşhis SQL Kütüphanesi", module: "Oracle", text: lib.join("\n"), sourcePath: "src/lib/karmed/sql-library.ts" });

for (const d of docs) {
  const r = await ingestWithSql(sql, { ...d, origin: "seed" });
  console.log(`#${r.documentId} ${d.title}: ${r.chunks} parça`);
}
const [c] = await sql`select (select count(*) from kb_documents)::int d, (select count(*) from kb_chunks)::int c,
  (select count(*) from embedding_jobs where source_type='kb_chunk')::int j`;
console.log(`Toplam belge: ${c.d} | parça: ${c.c} | embedding işi: ${c.j}`);
await sql.end();

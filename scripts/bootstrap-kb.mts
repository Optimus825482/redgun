// İlk açılışta bilgi tabanı boşsa Karmed şemasını (EDMX) ve belgeleri yükler. Doluysa hiçbir şey yapmaz.
import postgres from "postgres";
import { spawnSync } from "node:child_process";

const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const [{ t }] = await sql`select count(*)::int as t from schema_tables`;
const [{ d }] = await sql`select count(*)::int as d from kb_documents`;
await sql.end();

const run = (f: string) => {
  const r = spawnSync("npx", ["tsx", f], { stdio: "inherit" });
  if (r.status) process.exit(r.status);
};
if (t === 0) { console.log("REDGUN: Karmed şeması içe aktarılıyor..."); run("scripts/import-edmx.mts"); }
if (d === 0) { console.log("REDGUN: Karmed belgeleri yükleniyor..."); run("scripts/ingest-docs.mts"); }

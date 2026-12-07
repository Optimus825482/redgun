// EDMX (Karmed EF modeli) → schema_tables / schema_columns / schema_relations + embedding kuyruğu.
// Kullanım: npx tsx --env-file=.env.local scripts/import-edmx.mts [edmx yolu]
// Tekrar çalıştırılabilir: katalog tabloları temizlenip yeniden yazılır (num_rows korunur).
import { createReadStream } from "node:fs";
import sax from "sax";
import postgres from "postgres";

const file = process.argv[2] ?? "docs/LibBaseFacade.Context.KarMedContext.edmx";

type CProp = { name: string };
type CType = { name: string; module: string | null; props: CProp[] };
type SProp = { name: string; type: string | null; maxLength: number | null; precision: number | null; scale: number | null; nullable: boolean };
type SType = { name: string; key: string[]; props: SProp[] };
type SSet = { name: string; type: string; schema: string; table: string };
type Assoc = { name: string; ends: Record<string, string>; principal?: { role: string; cols: string[] }; dependent?: { role: string; cols: string[] } };

// Bölümler: conceptual (CSDL), mapping (MSL), storage (SSDL)
let section: "c" | "m" | "s" | null = null;
const cTypes = new Map<string, CType>();
const sTypes = new Map<string, SType>();
const sSets: SSet[] = [];
const assocs: Assoc[] = [];
// MSL: StoreEntitySet → { cType, prop→col }
const maps = new Map<string, { cType: string; cols: Map<string, string> }>();

let curC: CType | null = null;
let curS: SType | null = null;
let inKey = false;
let curA: Assoc | null = null;
let curRC: "principal" | "dependent" | null = null;
let curMapType: string | null = null;
let curMap: { cType: string; cols: Map<string, string> } | null = null;

const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
const local = (n: string) => n.slice(n.lastIndexOf(":") + 1);
const stripSelf = (t: string) => t.replace(/^Self\./, "").replace(/^.*\./, "");

const parser = sax.createStream(true, { trim: true });
parser.on("opentag", (node) => {
  const n = local(node.name);
  const a = node.attributes as Record<string, string>;
  if (n === "ConceptualModels") section = "c";
  else if (n === "Mappings") section = "m";
  else if (n === "StorageModels") section = "s";
  if (section === "c") {
    if (n === "EntityType") {
      const clr = Object.entries(a).find(([k]) => local(k) === "ClrType")?.[1] ?? "";
      const m = /LibKRMDBaseEntity\.Entity\.([A-Za-z0-9_]+)\./.exec(clr);
      curC = { name: a.Name, module: m ? m[1] : null, props: [] };
      cTypes.set(a.Name, curC);
    } else if (n === "Property" && curC) curC.props.push({ name: a.Name });
  } else if (section === "m") {
    if (n === "EntityTypeMapping") curMapType = stripSelf(a.TypeName ?? "");
    else if (n === "MappingFragment" && curMapType) {
      curMap = { cType: curMapType, cols: new Map() };
      maps.set(a.StoreEntitySet, curMap);
    } else if (n === "ScalarProperty" && curMap) curMap.cols.set(a.Name, a.ColumnName);
  } else if (section === "s") {
    if (n === "EntityType") { curS = { name: a.Name, key: [], props: [] }; sTypes.set(a.Name, curS); }
    else if (n === "Key") inKey = true;
    else if (n === "PropertyRef" && inKey && curS) curS.key.push(a.Name);
    else if (n === "Property" && curS) {
      curS.props.push({
        name: a.Name, type: a.Type ?? null, maxLength: num(a.MaxLength), precision: num(a.Precision),
        scale: num(a.Scale), nullable: a.Nullable !== "false",
      });
    } else if (n === "EntitySet" && a.Table) sSets.push({ name: a.Name, type: stripSelf(a.EntityType), schema: a.Schema ?? "HBYS", table: a.Table });
    else if (n === "Association") { curA = { name: a.Name, ends: {} }; assocs.push(curA); }
    else if (n === "End" && curA) curA.ends[a.Role] = stripSelf(a.Type);
    else if (n === "Principal" && curA) { curRC = "principal"; curA.principal = { role: a.Role, cols: [] }; }
    else if (n === "Dependent" && curA) { curRC = "dependent"; curA.dependent = { role: a.Role, cols: [] }; }
    else if (n === "PropertyRef" && curA && curRC) curA[curRC]!.cols.push(a.Name);
  }
});
parser.on("closetag", (name) => {
  const n = local(name);
  if (n === "ConceptualModels" || n === "Mappings" || n === "StorageModels") section = null;
  else if (n === "EntityType") { curC = null; curS = null; }
  else if (n === "Key") inKey = false;
  else if (n === "Association") curA = null;
  else if (n === "Principal" || n === "Dependent") curRC = null;
  else if (n === "EntityTypeMapping") curMapType = null;
  else if (n === "MappingFragment") curMap = null;
});

const t0 = Date.now();
await new Promise<void>((res, rej) => {
  parser.on("end", () => res());
  parser.on("error", rej);
  createReadStream(file, { encoding: "utf8" }).pipe(parser);
});
console.log(`Ayrıştırıldı (${((Date.now() - t0) / 1000).toFixed(1)} sn): CSDL ${cTypes.size}, SSDL ${sTypes.size}, set ${sSets.length}, assoc ${assocs.length}`);

// ── Tabloları kur ──
type Tbl = { key: string; owner: string; tableName: string; entityName: string | null; module: string | null; cols: Array<SProp & { propertyName: string | null; isPk: boolean; ord: number }>; rels: string[] };
const tables = new Map<string, Tbl>(); // OWNER.TABLE → Tbl
const typeToTable = new Map<string, Tbl>(); // SSDL type → Tbl
for (const s of sSets) {
  const st = sTypes.get(s.type);
  if (!st) continue;
  const key = `${s.schema.toUpperCase()}.${s.table.toUpperCase()}`;
  if (tables.has(key)) { typeToTable.set(s.type, tables.get(key)!); continue; }
  const m = maps.get(s.name);
  const ct = m ? cTypes.get(m.cType) : undefined;
  const rev = new Map<string, string>();
  if (m) for (const [p, c] of m.cols) rev.set(c, p);
  const t: Tbl = {
    key, owner: s.schema.toUpperCase(), tableName: s.table.toUpperCase(),
    entityName: ct?.name ?? m?.cType ?? s.name, module: ct?.module ?? null,
    cols: st.props.map((p, i) => ({ ...p, name: p.name.toUpperCase(), propertyName: rev.get(p.name) ?? null, isPk: st.key.includes(p.name), ord: i + 1 })),
    rels: [],
  };
  tables.set(key, t);
  typeToTable.set(s.type, t);
}

// ── İlişkiler (SSDL) ──
type Rel = { name: string; child: Tbl; childCols: string[]; parent: Tbl; parentCols: string[] };
const rels: Rel[] = [];
for (const a of assocs) {
  if (!a.principal || !a.dependent) continue;
  const parent = typeToTable.get(a.ends[a.principal.role]);
  const child = typeToTable.get(a.ends[a.dependent.role]);
  if (!parent || !child) continue;
  const r: Rel = { name: a.name, child, childCols: a.dependent.cols.map((c) => c.toUpperCase()), parent, parentCols: a.principal.cols.map((c) => c.toUpperCase()) };
  rels.push(r);
  child.rels.push(`${r.childCols.join(",")} → ${parent.tableName}.${r.parentCols.join(",")}`);
  if (parent !== child) parent.rels.push(`${child.tableName}.${r.childCols.join(",")} → ${r.parentCols.join(",")}`);
}

// ── Tablo kartı ──
const AUDIT = /^KRMD/;
function card(t: Tbl): string {
  const cols = t.cols.filter((c) => !AUDIT.test(c.name)).map((c) => (c.isPk ? `${c.name}(PK)` : c.name));
  const hasAudit = t.cols.some((c) => AUDIT.test(c.name));
  let s = `Modül: ${t.module ?? "?"} | Tablo: ${t.key} (${t.entityName ?? "-"}) | Kolonlar: ${cols.join(", ")}${hasAudit ? ", KRMD_* (denetim)" : ""}`;
  if (s.length > 1100) s = s.slice(0, 1100).replace(/,[^,]*$/, "") + ", …";
  if (t.rels.length) {
    let r = ` | İlişkiler: ${t.rels.join("; ")}`;
    if (s.length + r.length > 1500) r = r.slice(0, 1500 - s.length).replace(/;[^;]*$/, "") + "; …";
    s += r;
  }
  return s.slice(0, 1500);
}

// ── Yaz ──
const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
const prevRows = new Map<string, number | null>();
for (const r of await sql`select owner, table_name, num_rows from schema_tables where num_rows is not null`)
  prevRows.set(`${r.owner}.${r.table_name}`, r.num_rows);

const list = [...tables.values()];
await sql.begin(async (tx) => {
  await tx`delete from embedding_jobs where source_type = 'schema_table'`;
  await tx`truncate schema_relations, schema_columns, schema_tables restart identity cascade`;
  const ids = new Map<string, number>();
  for (let i = 0; i < list.length; i += 500) {
    const batch = list.slice(i, i + 500).map((t) => ({
      owner: t.owner, table_name: t.tableName, entity_name: t.entityName, module: t.module,
      column_count: t.cols.length, num_rows: prevRows.get(t.key) ?? null, card: card(t),
    }));
    const rows = await tx`insert into schema_tables ${tx(batch)} returning id, owner, table_name`;
    for (const r of rows) ids.set(`${r.owner}.${r.table_name}`, r.id);
  }
  const cols = list.flatMap((t) => t.cols.map((c) => ({
    table_id: ids.get(t.key)!, column_name: c.name, property_name: c.propertyName, data_type: c.type,
    max_length: c.maxLength, precision: c.precision, scale: c.scale, nullable: c.nullable, is_pk: c.isPk, ord: c.ord,
  })));
  for (let i = 0; i < cols.length; i += 2000) await tx`insert into schema_columns ${tx(cols.slice(i, i + 2000))}`;
  const relRows = rels.map((r) => ({
    name: r.name, child_table_id: ids.get(r.child.key)!, child_columns: tx.json(r.childCols),
    parent_table_id: ids.get(r.parent.key)!, parent_columns: tx.json(r.parentCols),
  }));
  for (let i = 0; i < relRows.length; i += 1000) await tx`insert into schema_relations ${tx(relRows.slice(i, i + 1000))}`;
  await tx`insert into embedding_jobs (source_type, source_id, model_id)
           select 'schema_table', id::text, null from schema_tables
           on conflict do nothing`;
});

const [c] = await sql`select
  (select count(*) from schema_tables)::int as tables,
  (select count(*) from schema_columns)::int as columns,
  (select count(*) from schema_relations)::int as relations,
  (select count(*) from embedding_jobs where source_type='schema_table')::int as jobs,
  (select count(distinct module) from schema_tables)::int as modules`;
console.log(`Tablo: ${c.tables} | Kolon: ${c.columns} | İlişki: ${c.relations} | Modül: ${c.modules} | Embedding işi: ${c.jobs}`);
await sql.end();

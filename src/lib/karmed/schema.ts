import "server-only";
import { pg } from "@/lib/db/client";
import { embedQuery, rrf, vectorSearch } from "@/lib/embed";
import { extractSqlIdentifiers } from "./sql-identifiers";

/** Türkçe karakterleri ASCII büyük harfe çevirir: "yatış" → "YATIS" */
export function toAsciiUpper(s: string): string {
  return s
    .replace(/[ıİ]/g, "I").replace(/[şŞ]/g, "S").replace(/[ğĞ]/g, "G")
    .replace(/[üÜ]/g, "U").replace(/[öÖ]/g, "O").replace(/[çÇ]/g, "C")
    .toUpperCase();
}

const STOP = new Set(["HANGI", "TABLO", "TABLODA", "TABLOSU", "TABLOLAR", "NEREDE", "KOLON", "KOLONU", "ALAN", "ALANI", "ILE", "VE",
  "BIR", "NE", "BU", "ICIN", "OLAN", "VAR", "MI", "MU", "NASIL", "BILGI", "BILGISI", "BILGILERI", "TUTULUYOR", "KAYDI", "DA", "DE"]);
const SUFFIX = /(LARININ|LERININ|LARIN|LERIN|LARI|LERI|NIN|NUN|DAKI|DEKI|DAN|DEN|TAN|TEN|LAR|LER|IN|UN|SI|I)$/;

function terms(query: string): string[] {
  const words: string[] = [];
  for (const w of toAsciiUpper(query).split(/[^A-Z0-9_$#]+/)) {
    if (w.length < 2 || STOP.has(w)) continue;
    const stem = w.replace(SUFFIX, "");
    words.push(stem.length >= 4 ? stem : w);
  }
  const out = new Set(words);
  // Komşu kelimeler: "yatış tarihi" → YATIS_TARIH (kolon/tablo adlarında güçlü sinyal)
  for (let i = 0; i < words.length - 1; i++) out.add(`${words[i]}_${words[i + 1]}`);
  return [...out].slice(0, 16);
}

export type TableHit = { tableId: number; owner: string; tableName: string; entityName: string | null; module: string | null; score: number };

export async function searchTables(query: string, k = 8): Promise<TableHit[]> {
  const t = terms(query);
  if (!t.length && !query.trim()) return [];
  const n = k * 4;
  const likes = t.map((x) => `%${x.replace(/[%_]/g, (c) => `\\${c}`)}%`);
  const tsq = t.filter((x) => !x.includes("_")).map((x) => `${x.toLowerCase().replace(/[^a-z0-9]/g, "")}:*`).filter((x) => x.length > 2).join(" | ");

  const [fts, like, cols, vec] = await Promise.all([
    tsq
      ? pg<{ id: number }[]>`
          select id from schema_tables, to_tsquery('simple', ${tsq}) q
          where tsv @@ q order by ts_rank(tsv, q) desc, length(table_name) limit ${n}`
      : Promise.resolve([]),
    likes.length
      ? pg<{ id: number }[]>`
          select id from (
            select id, table_name,
              (select count(*) from unnest(${likes}::text[]) p where table_name ilike p or entity_name ilike p) as hits
            from schema_tables) x
          where hits > 0 order by hits desc, length(table_name) limit ${n}`
      : Promise.resolve([]),
    likes.length
      ? pg<{ id: number }[]>`
          select c.table_id as id, count(distinct p) as hits, count(*) as cnt
          from schema_columns c, unnest(${likes}::text[]) p
          where c.column_name ilike p
          group by c.table_id order by hits desc, cnt desc limit ${n}`
      : Promise.resolve([]),
    embedQuery(query).then((e) => (e ? vectorSearch("schema_table", e, n) : [])).catch(() => []),
  ]);

  const fused = rrf([fts.map((r) => String(r.id)), like.map((r) => String(r.id)), cols.map((r) => String(r.id)), vec.map((v) => v.sourceId)]).slice(0, k);
  if (!fused.length) return [];
  const ids = fused.map((f) => Number(f.id));
  const rows = await pg<{ id: number; owner: string; table_name: string; entity_name: string | null; module: string | null }[]>`
    select id, owner, table_name, entity_name, module from schema_tables where id = any(${ids})`;
  const m = new Map(rows.map((r) => [String(r.id), r]));
  return fused.flatMap((f) => {
    const r = m.get(f.id);
    return r ? [{ tableId: r.id, owner: r.owner, tableName: r.table_name, entityName: r.entity_name, module: r.module, score: f.score }] : [];
  });
}

export type TableDetail = {
  tableId: number; owner: string; tableName: string; entityName: string | null; module: string | null; numRows: number | null;
  columns: Array<{ columnName: string; dataType: string | null; maxLength: number | null; nullable: boolean; isPk: boolean }>;
  /** direction 'parent': otherTable bu tablonun parent'ı (bu tablo FK tutar); 'child': otherTable bu tabloya FK tutar. otherTable = OWNER.TABLO */
  relations: Array<{ direction: "parent" | "child"; otherTable: string; columns: string[]; otherColumns: string[] }>;
};

/** "HBYS.TABLO" veya "tablo" (büyük/küçük harf duyarsız). Sahip verilmezse HBYS öncelikli. */
export async function getTableDetail(tableName: string): Promise<TableDetail | null> {
  const raw = tableName.trim().replace(/"/g, "");
  if (!raw) return null;
  const parts = raw.toUpperCase().split(".");
  const name = parts.pop()!;
  const owner = parts.pop() ?? null;
  const [t] = await pg<{ id: number; owner: string; table_name: string; entity_name: string | null; module: string | null; num_rows: number | null }[]>`
    select id, owner, table_name, entity_name, module, num_rows from schema_tables
    where upper(table_name) = ${name} ${owner ? pg`and upper(owner) = ${owner}` : pg``}
    order by (owner = 'HBYS') desc limit 1`;
  if (!t) return null;
  const [columns, asChild, asParent] = await Promise.all([
    pg<{ column_name: string; data_type: string | null; max_length: number | null; nullable: boolean; is_pk: boolean }[]>`
      select column_name, data_type, max_length, nullable, is_pk from schema_columns where table_id = ${t.id} order by ord`,
    pg<{ other: string; cols: string[]; other_cols: string[] }[]>`
      select p.owner || '.' || p.table_name as other, r.child_columns as cols, r.parent_columns as other_cols
      from schema_relations r join schema_tables p on p.id = r.parent_table_id where r.child_table_id = ${t.id}`,
    pg<{ other: string; cols: string[]; other_cols: string[] }[]>`
      select c.owner || '.' || c.table_name as other, r.parent_columns as cols, r.child_columns as other_cols
      from schema_relations r join schema_tables c on c.id = r.child_table_id where r.parent_table_id = ${t.id}`,
  ]);
  return {
    tableId: t.id, owner: t.owner, tableName: t.table_name, entityName: t.entity_name, module: t.module, numRows: t.num_rows,
    columns: columns.map((c) => ({ columnName: c.column_name, dataType: c.data_type, maxLength: c.max_length, nullable: c.nullable, isPk: c.is_pk })),
    relations: [
      ...asChild.map((r) => ({ direction: "parent" as const, otherTable: r.other, columns: r.cols, otherColumns: r.other_cols })),
      ...asParent.map((r) => ({ direction: "child" as const, otherTable: r.other, columns: r.cols, otherColumns: r.other_cols })),
    ],
  };
}

/** SQL'deki tablo/kolon adlarını katalogla karşılaştırır. Sistem görünümleri, CTE'ler, anahtar kelimeler yok sayılır. */
export async function validateSqlIdentifiers(sql: string): Promise<{ unknownTables: string[]; unknownColumns: string[] }> {
  const ids = extractSqlIdentifiers(sql);
  if (!ids.tables.length) return { unknownTables: [], unknownColumns: [] };
  const names = [...new Set(ids.tables.map((t) => t.name))];
  const found = await pg<{ id: number; owner: string; table_name: string }[]>`
    select id, owner, table_name from schema_tables where table_name = any(${names})`;
  const resolve = (owner: string | null, name: string) =>
    found.filter((f) => f.table_name === name && (!owner || f.owner === owner))
      .sort((a, b) => Number(b.owner === "HBYS") - Number(a.owner === "HBYS"))[0];

  const unknownTables: string[] = [];
  const tableIds = new Map<string, number>();
  for (const t of ids.tables) {
    const f = resolve(t.owner, t.name);
    const key = t.owner ? `${t.owner}.${t.name}` : t.name;
    if (!f) unknownTables.push(key);
    else tableIds.set(`${t.owner ?? ""}.${t.name}`, f.id);
  }
  const knownIds = [...new Set(tableIds.values())];
  const colRows = knownIds.length
    ? await pg<{ table_id: number; column_name: string }[]>`
        select table_id, column_name from schema_columns where table_id = any(${knownIds})`
    : [];
  const colsByTable = new Map<number, Set<string>>();
  for (const c of colRows) {
    if (!colsByTable.has(c.table_id)) colsByTable.set(c.table_id, new Set());
    colsByTable.get(c.table_id)!.add(c.column_name);
  }

  const unknownColumns = new Set<string>();
  for (const c of ids.qualifiedColumns) {
    const id = tableIds.get(`${c.owner ?? ""}.${c.table}`);
    if (id == null) continue; // tablo zaten bilinmeyen
    if (!colsByTable.get(id)?.has(c.column)) unknownColumns.add(`${c.table}.${c.column}`);
  }
  if (!unknownTables.length && ids.bareColumns.length) {
    const all = new Set<string>();
    for (const s of colsByTable.values()) for (const c of s) all.add(c);
    for (const c of ids.bareColumns) if (!all.has(c)) unknownColumns.add(c);
  }
  return { unknownTables, unknownColumns: [...unknownColumns] };
}

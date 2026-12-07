// SQL'den tablo ve kolon referanslarını çıkarır (saf, basit tokenizer). Yanlış pozitifi düşük tutmak için
// emin olunamayan durumlar (alt sorgu/CTE/sistem görünümü içeren sorgularda çıplak kolonlar) atlanır.
import { tokenizeSql, type SqlToken } from "./sql-guard.ts";

export type SqlIdentifiers = {
  /** Katalogda aranacak tablolar (sistem görünümleri/CTE/dual hariç) */
  tables: Array<{ owner: string | null; name: string }>;
  /** alias.kolon veya tablo.kolon → çözümlenmiş tablo adıyla */
  qualifiedColumns: Array<{ owner: string | null; table: string; column: string }>;
  /** Çıplak kolonlar (yalnızca tüm kaynaklar katalog tablosuysa dolu) */
  bareColumns: string[];
};

const KEYWORDS = new Set(`SELECT FROM WHERE AND OR NOT IN IS NULL LIKE BETWEEN EXISTS CASE WHEN THEN ELSE END AS ON JOIN
INNER LEFT RIGHT FULL OUTER CROSS NATURAL USING GROUP BY ORDER HAVING UNION ALL INTERSECT MINUS EXCEPT DISTINCT UNIQUE ASC DESC
NULLS FIRST LAST WITH CONNECT START PRIOR LEVEL ROWNUM ROWID SYSDATE SYSTIMESTAMP CURRENT_DATE CURRENT_TIMESTAMP USER UID DUAL
TRUE FALSE OVER PARTITION ROWS ROW RANGE UNBOUNDED PRECEDING FOLLOWING CURRENT FETCH NEXT ONLY OFFSET INTERVAL DAY MONTH YEAR
HOUR MINUTE SECOND DATE TIMESTAMP ESCAPE ANY SOME PIVOT UNPIVOT FOR SIBLINGS NOCYCLE KEEP WITHIN SAMPLE CURRVAL NEXTVAL
LATERAL NUMBER VARCHAR2 NVARCHAR2 VARCHAR CHAR NCHAR INTEGER INT FLOAT CLOB NCLOB BLOB RAW LONG DECIMAL TO ZONE LOCAL
MATERIALIZE INLINE PERCENT TIES SEARCH DEPTH BREADTH CYCLE SET CONNECT_BY_ROOT CONNECT_BY_ISLEAF SYS_CONNECT_BY_PATH
MEMBER OF SUBMULTISET EMPTY UPDATE NOWAIT WAIT SKIP LOCKED DBTIMEZONE SESSIONTIMEZONE ORA_ROWSCN OBJECT_VALUE COLUMN_VALUE
FORMAT JSON VALUE ERROR DEFAULT CONVERSION`.split(/\s+/));

const CLAUSE_END = new Set(["WHERE", "GROUP", "ORDER", "HAVING", "CONNECT", "START", "UNION", "INTERSECT", "MINUS", "FETCH",
  "ON", "USING", "JOIN", "INNER", "LEFT", "RIGHT", "FULL", "CROSS", "NATURAL", "PIVOT", "UNPIVOT", "MODEL", "FOR", "OFFSET", "SAMPLE", "PARTITION"]);

export function isSystemObject(name: string): boolean {
  const n = name.toUpperCase();
  return n === "DUAL" || /^(G?V\$|V_\$|GV_\$|DBA_|ALL_|USER_|CDB_|X\$|SYS\.|DBMS_|NLS_|SESSION_|ROLE_|TABLE_PRIVILEGES|DICTIONARY|DICT$)/.test(n);
}

const SYS_OWNERS = new Set(["SYS", "SYSTEM", "PUBLIC", "XDB", "MDSYS", "CTXSYS", "OUTLN"]);

export function extractSqlIdentifiers(sql: string): SqlIdentifiers {
  const { tokens } = tokenizeSql(sql);
  const toks: SqlToken[] = tokens.map((t) => (t.type === "quoted" ? { type: "word", value: t.value } : t));
  const U = (i: number) => (toks[i]?.type === "word" ? toks[i].value.toUpperCase() : null);
  const isOp = (i: number, v: string) => toks[i]?.type === "op" && toks[i].value === v;

  const tables: Array<{ owner: string | null; name: string }> = [];
  const aliases = new Map<string, { owner: string | null; name: string } | null>(); // null → bilinmeyen kaynak (alt sorgu/sistem)
  const cte = new Set<string>();
  const columnAliases = new Set<string>();
  const consumed = new Set<number>(); // tablo/alias/owner olarak kullanılan token indeksleri
  let uncertain = false; // çıplak kolon kontrolünü kapatır

  // CTE adları: WITH x AS ( , y AS (  ve x (c1, c2) AS (
  for (let i = 0; i < toks.length; i++) {
    const w = U(i);
    if (!w || KEYWORDS.has(w)) continue;
    if (U(i + 1) === "AS" && isOp(i + 2, "(") && (U(i - 1) === "WITH" || isOp(i - 1, ","))) { cte.add(w); uncertain = true; }
    if (isOp(i + 1, "(") && (U(i - 1) === "WITH" || (isOp(i - 1, ",") && cteListContext(i)))) {
      // x (c1, c2) AS (
      let j = i + 2;
      const cols: string[] = [];
      while (j < toks.length && !isOp(j, ")")) { const c = U(j); if (c) cols.push(c); j++; }
      if (U(j + 1) === "AS") { cte.add(w); cols.forEach((c) => columnAliases.add(c)); uncertain = true; }
    }
  }
  function cteListContext(i: number) {
    // önceki ')' ile kapanan bir CTE gövdesinden sonra mı?
    return isOp(i - 2, ")");
  }

  // Tablo referansları
  const parseRef = (i: number): number => {
    if (isOp(i, "(")) { uncertain = true; return skipAlias(skipParens(i), null); }
    const w = U(i);
    if (!w) return i;
    if (w === "TABLE" || w === "LATERAL" || w === "XMLTABLE" || w === "JSON_TABLE") { uncertain = true; return skipAlias(isOp(i + 1, "(") ? skipParens(i + 1) : i + 1, null); }
    let owner: string | null = null;
    let name = w;
    let j = i + 1;
    consumed.add(i);
    if (isOp(j, ".") && U(j + 1)) { owner = w; name = U(j + 1)!; consumed.add(j + 1); j += 2; }
    if (isOp(j, "@")) { uncertain = true; j += 2; } // dblink
    let src: { owner: string | null; name: string } | null = { owner, name };
    if (cte.has(name) && !owner) src = null;
    else if (isSystemObject(name) || isSystemObject(owner ? `${owner}.${name}` : name) || (owner && SYS_OWNERS.has(owner))) { src = null; uncertain = true; }
    else tables.push(src);
    aliases.set(name, src);
    if (owner) aliases.set(`${owner}.${name}`, src);
    return skipAlias(j, src);
  };
  const skipAlias = (j: number, src: { owner: string | null; name: string } | null): number => {
    if (U(j) === "AS" && U(j + 1)) { aliases.set(U(j + 1)!, src); consumed.add(j + 1); return j + 2; }
    const a = U(j);
    if (a && !KEYWORDS.has(a) && !CLAUSE_END.has(a)) { aliases.set(a, src); consumed.add(j); return j + 1; }
    return j;
  };
  const skipParens = (i: number): number => {
    let d = 0;
    for (let j = i; j < toks.length; j++) {
      if (isOp(j, "(")) d++;
      else if (isOp(j, ")")) { d--; if (d === 0) return j + 1; }
    }
    return toks.length;
  };

  for (let i = 0; i < toks.length; i++) {
    const w = U(i);
    if (w === "FROM" || w === "JOIN") {
      // DELETE/EXTRACT(x FROM y), TRIM(... FROM ...) — fonksiyon içi FROM'u atla
      if (w === "FROM" && insideFunctionCall(i)) continue;
      let j = isOp(i + 1, "(") ? i + 1 : i + 1;
      const startsSubquery = isOp(j, "(") && U(j + 1) && ["SELECT", "WITH"].includes(U(j + 1)!);
      if (startsSubquery) { uncertain = true; continue; } // alt sorgu doğrusal taramada işlenir; alias'ı sonra
      j = parseRef(j);
      if (w === "FROM") while (isOp(j, ",")) j = parseRef(j + 1);
    }
  }
  // Alt sorgu alias'ları: ") alias" — bilinmeyen kaynak
  for (let i = 0; i < toks.length; i++) {
    if (!isOp(i, ")")) continue;
    const a = U(i + 1) === "AS" ? U(i + 2) : U(i + 1);
    if (a && !KEYWORDS.has(a) && !CLAUSE_END.has(a) && !aliases.has(a)) {
      // Fonksiyon sonrası kolon alias'ı da olabilir; ikisi de güvenli: kolon alias'ı listesine ve bilinmeyen kaynak olarak ekle
      columnAliases.add(a);
      if (fromContextBefore(i)) aliases.set(a, null);
    }
  }
  function fromContextBefore(closeIdx: number) {
    // eşleşen '(' öncesi FROM/JOIN/',' mı?
    let d = 0;
    for (let j = closeIdx; j >= 0; j--) {
      if (isOp(j, ")")) d++;
      else if (isOp(j, "(")) { d--; if (d === 0) return U(j - 1) === "FROM" || U(j - 1) === "JOIN" || isOp(j - 1, ","); }
    }
    return false;
  }
  function insideFunctionCall(i: number) {
    let d = 0;
    for (let j = i - 1; j >= 0; j--) {
      if (isOp(j, ")")) d++;
      else if (isOp(j, "(")) {
        if (d === 0) return toks[j - 1]?.type === "word" && !["IN", "FROM", "JOIN", "EXISTS", "AS", "ON", "AND", "OR", "WHERE", "SELECT"].includes(U(j - 1)!) && U(j + 1) !== "SELECT" && U(j + 1) !== "WITH";
        d--;
      }
    }
    return false;
  }

  // Kolon alias'ları: AS x ; "ifade x" (ardından , veya FROM)
  for (let i = 0; i < toks.length; i++) {
    const w = U(i);
    if (w === "AS" && U(i + 1) && !isOp(i + 2, "(")) columnAliases.add(U(i + 1)!);
    if (w && !KEYWORDS.has(w) && (isOp(i + 1, ",") || U(i + 1) === "FROM") && i > 0) {
      const p = toks[i - 1];
      const pw = U(i - 1);
      if ((p.type === "word" && pw && !KEYWORDS.has(pw)) || (p.type === "op" && p.value === ")") || p.type === "number" || p.type === "string") columnAliases.add(w);
    }
  }

  const qualifiedColumns: SqlIdentifiers["qualifiedColumns"] = [];
  const bare = new Set<string>();
  for (let i = 0; i < toks.length; i++) {
    if (consumed.has(i)) continue;
    const w = U(i);
    if (!w) continue;
    if (isOp(i - 1, ".")) continue; // önceki zincirin parçası
    if (isOp(i + 1, ".") && U(i + 2)) {
      // a.b veya a.b.c
      const a = w;
      const b = U(i + 2)!;
      if (isOp(i + 3, ".") && U(i + 4)) {
        const src = aliases.get(`${a}.${b}`);
        if (src) qualifiedColumns.push({ owner: src.owner, table: src.name, column: U(i + 4)! });
        i += 4; continue;
      }
      if (isOp(i + 3, "(")) { i += 2; continue; } // paket.fonksiyon(
      if (aliases.has(a)) {
        const src = aliases.get(a);
        if (src && b !== "*" && !["ROWID", "ROWNUM", "NEXTVAL", "CURRVAL"].includes(b)) qualifiedColumns.push({ owner: src.owner, table: src.name, column: b });
      }
      i += 2; continue;
    }
    if (isOp(i + 1, "(")) continue; // fonksiyon
    if (KEYWORDS.has(w) || aliases.has(w) || cte.has(w) || columnAliases.has(w)) continue;
    if (isOp(i + 1, "=") && isOp(i + 2, ">")) continue;
    if (toks[i + 1]?.type === "op" && toks[i + 1].value === "=>") continue; // isimli parametre
    bare.add(w);
  }

  return {
    tables: dedupe(tables, (t) => `${t.owner ?? ""}.${t.name}`),
    qualifiedColumns: dedupe(qualifiedColumns, (c) => `${c.owner ?? ""}.${c.table}.${c.column}`),
    bareColumns: uncertain || tables.length === 0 ? [] : [...bare],
  };
}

function dedupe<T>(arr: T[], key: (t: T) => string): T[] {
  const m = new Map<string, T>();
  for (const x of arr) if (!m.has(key(x))) m.set(key(x), x);
  return [...m.values()];
}

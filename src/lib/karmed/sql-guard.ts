// SQL üretim koruyucusu (saf, DB'siz): yalnızca tek bir SELECT/WITH, satır sınırı zorunlu.

export type SqlToken = { type: "word" | "quoted" | "string" | "number" | "op" | "bindvar"; value: string };

/** Yorumları atar, string literal'leri tek token yapar. Hatalı/kapanmamış literal'de `unterminated` döner. */
export function tokenizeSql(sql: string): { tokens: SqlToken[]; unterminated: boolean } {
  const tokens: SqlToken[] = [];
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const ch = sql[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "-" && sql[i + 1] === "-") { while (i < n && sql[i] !== "\n") i++; continue; }
    if (ch === "/" && sql[i + 1] === "*") {
      const e = sql.indexOf("*/", i + 2);
      if (e < 0) return { tokens, unterminated: true };
      i = e + 2; continue;
    }
    // Oracle q-quote: q'[...]'
    if ((ch === "q" || ch === "Q") && sql[i + 1] === "'" && i + 2 < n && !/[\w$#]/.test(sql[i - 1] ?? "")) {
      const open = sql[i + 2];
      const close = ({ "[": "]", "(": ")", "{": "}", "<": ">" } as Record<string, string>)[open] ?? open;
      const e = sql.indexOf(close + "'", i + 3);
      if (e < 0) return { tokens, unterminated: true };
      tokens.push({ type: "string", value: sql.slice(i, e + 2) });
      i = e + 2; continue;
    }
    if (ch === "'") {
      let j = i + 1;
      for (;;) {
        if (j >= n) return { tokens, unterminated: true };
        if (sql[j] === "'") { if (sql[j + 1] === "'") { j += 2; continue; } break; }
        j++;
      }
      tokens.push({ type: "string", value: sql.slice(i, j + 1) });
      i = j + 1; continue;
    }
    if (ch === '"') {
      const e = sql.indexOf('"', i + 1);
      if (e < 0) return { tokens, unterminated: true };
      tokens.push({ type: "quoted", value: sql.slice(i + 1, e) });
      i = e + 1; continue;
    }
    if (/[A-Za-z_À-ɏ]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[\w$#À-ɏ]/.test(sql[j])) j++;
      tokens.push({ type: "word", value: sql.slice(i, j) });
      i = j; continue;
    }
    if (/\d/.test(ch)) {
      let j = i + 1;
      while (j < n && /[\d.eE]/.test(sql[j])) j++;
      tokens.push({ type: "number", value: sql.slice(i, j) });
      i = j; continue;
    }
    if (ch === ":" && /[A-Za-z_]/.test(sql[i + 1] ?? "")) {
      let j = i + 1;
      while (j < n && /\w/.test(sql[j])) j++;
      tokens.push({ type: "bindvar", value: sql.slice(i, j) });
      i = j; continue;
    }
    const two = sql.slice(i, i + 2);
    if (["<=", ">=", "<>", "!=", "||", "=>", ":="].includes(two)) { tokens.push({ type: "op", value: two }); i += 2; continue; }
    tokens.push({ type: "op", value: ch });
    i++;
  }
  return { tokens, unterminated: false };
}

const FORBIDDEN = new Set([
  "INSERT", "UPDATE", "DELETE", "MERGE", "DROP", "ALTER", "TRUNCATE", "CREATE", "GRANT", "REVOKE",
  "COMMIT", "ROLLBACK", "EXECUTE", "EXEC", "BEGIN", "DECLARE", "CALL", "LOCK", "RENAME", "PURGE",
  "FLASHBACK", "SAVEPOINT", "AUDIT", "NOAUDIT", "ANALYZE", "COMMENT",
]);

export function guardSql(
  sql: string,
  opts: { oracleVersion: "11g" | "12c+"; rowLimit?: number },
): { ok: boolean; sql: string; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const limit = Math.max(1, Math.floor(opts.rowLimit ?? 100));
  let text = sql.trim();
  const { tokens, unterminated } = tokenizeSql(text);
  if (unterminated) errors.push("Kapanmamış yorum, tırnak veya metin sabiti var.");
  if (!tokens.length) return { ok: false, sql: text, errors: ["Boş sorgu."], warnings };

  // Statement ayırıcıları: yalnızca sondaki tek ';' (veya SQL*Plus '/') kabul edilir
  const semis = tokens.map((t, i) => (t.type === "op" && t.value === ";" ? i : -1)).filter((i) => i >= 0);
  let toks = tokens;
  const last = tokens[tokens.length - 1];
  if (last.type === "op" && last.value === "/" ) { toks = toks.slice(0, -1); text = text.replace(/\/\s*$/, "").trim(); }
  if (semis.length > 0) {
    if (semis.length === 1 && semis[0] === toks.length - 1) {
      toks = toks.slice(0, -1);
      text = stripTrailingSemicolon(text);
    } else errors.push("Birden fazla SQL ifadesi var; yalnızca tek bir SELECT/WITH sorgusuna izin verilir.");
  }

  const first = toks.find((t) => t.type !== "op" || t.value !== "(");
  const firstWord = first?.type === "word" ? first.value.toUpperCase() : "";
  if (firstWord !== "SELECT" && firstWord !== "WITH") errors.push("Yalnızca SELECT veya WITH ile başlayan sorgulara izin verilir.");

  const words = toks.filter((t) => t.type === "word").map((t) => t.value.toUpperCase());
  const bad = [...new Set(words.filter((w) => FORBIDDEN.has(w)))];
  if (bad.length) errors.push(`Yasaklı komut/anahtar kelime: ${bad.join(", ")}.`);
  for (let i = 0; i < words.length - 1; i++) {
    if (words[i] === "FOR" && words[i + 1] === "UPDATE") { errors.push("FOR UPDATE (satır kilitleme) yasak."); break; }
  }
  if (toks.some((t) => t.type === "op" && t.value === "@")) warnings.push("Veritabanı bağlantısı (@dblink) kullanılıyor.");
  if (words.includes("DBMS_LOCK") || words.some((w) => w.startsWith("DBMS_") && !["DBMS_LOB", "DBMS_XPLAN", "DBMS_METADATA", "DBMS_UTILITY", "DBMS_RANDOM"].includes(w)))
    warnings.push("DBMS_* paket çağrısı var; yan etkisi olmadığından emin olun.");

  if (errors.length) return { ok: false, sql: text, errors, warnings };

  if (!hasRowLimit(toks)) {
    text = opts.oracleVersion === "11g"
      ? `SELECT * FROM (\n${text}\n) WHERE ROWNUM <= ${limit}`
      : `${text}\nFETCH FIRST ${limit} ROWS ONLY`;
    warnings.push(`Satır sınırı eklendi (${limit}).`);
  }
  return { ok: true, sql: text, errors, warnings };
}

function stripTrailingSemicolon(s: string) {
  return s.replace(/;\s*(--[^\n]*\s*|\/\*[\s\S]*?\*\/\s*)*$/, "").trim();
}

/** En dış seviyede veya herhangi bir seviyede ROWNUM / FETCH FIRST|NEXT ... ROWS var mı? */
function hasRowLimit(toks: SqlToken[]): boolean {
  const w = toks.map((t) => (t.type === "word" ? t.value.toUpperCase() : t.value));
  for (let i = 0; i < w.length; i++) {
    if (w[i] === "ROWNUM" && ["<", "<=", "="].includes(w[i + 1])) {
      // Dış seviyede değilse de kabul edilir; iç seviyede sınır dış sonucu da sınırlar varsayımı yapılmaz
      if (depthAt(toks, i) === 0) return true;
    }
    if (w[i] === "FETCH" && (w[i + 1] === "FIRST" || w[i + 1] === "NEXT") && depthAt(toks, i) === 0) return true;
  }
  return false;
}

function depthAt(toks: SqlToken[], idx: number) {
  let d = 0;
  for (let i = 0; i < idx; i++) {
    if (toks[i].type === "op" && toks[i].value === "(") d++;
    else if (toks[i].type === "op" && toks[i].value === ")") d--;
  }
  return d;
}

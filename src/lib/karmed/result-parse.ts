// Yapıştırılan sorgu sonucunu tabloya çevirir (saf): SQL Developer metin çıktısı, CSV/TSV, JSON dizi.

export type ParsedResult = {
  format: "text_table" | "csv" | "tsv" | "json" | "unknown";
  columns: string[];
  rows: string[][];
  truncated: boolean;
};

const MAX_ROWS = 200;

const cap = (r: Omit<ParsedResult, "truncated">): ParsedResult => ({
  ...r, rows: r.rows.slice(0, MAX_ROWS), truncated: r.rows.length > MAX_ROWS,
});

const cellStr = (v: unknown) => (v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

export function parseResultTable(raw: string): ParsedResult {
  const text = raw.replace(/\r\n?/g, "\n").replace(/^﻿/, "");
  const t = text.trim();
  if (!t) return { format: "unknown", columns: [], rows: [], truncated: false };

  // JSON
  if (t.startsWith("[") || t.startsWith("{")) {
    try {
      let j = JSON.parse(t) as unknown;
      if (j && !Array.isArray(j) && typeof j === "object") {
        const arr = Object.values(j as Record<string, unknown>).find(Array.isArray);
        j = arr ?? [j];
      }
      if (Array.isArray(j)) {
        if (j.every((x) => Array.isArray(x))) {
          const [h, ...rest] = j as unknown[][];
          return cap({ format: "json", columns: (h ?? []).map(cellStr), rows: rest.map((r) => r.map(cellStr)) });
        }
        const cols: string[] = [];
        for (const o of j) if (o && typeof o === "object") for (const k of Object.keys(o)) if (!cols.includes(k)) cols.push(k);
        return cap({
          format: "json", columns: cols,
          rows: j.map((o) => cols.map((c) => cellStr((o as Record<string, unknown>)?.[c]))),
        });
      }
    } catch { /* JSON değil */ }
  }

  const lines = text.split("\n");

  // SQL Developer / SQL*Plus metin tablosu
  const sepIdx = lines.findIndex((l, i) => i > 0 && /^\s*-{2,}(\s+-{2,})*\s*$/.test(l) && lines[i - 1].trim() !== "");
  if (sepIdx > 0) {
    const sep = lines[sepIdx];
    const spans: Array<[number, number]> = [];
    const re = /-+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sep))) spans.push([m.index, m.index + m[0].length]);
    const cut = (l: string) => spans.map(([a], i) => l.slice(a, i === spans.length - 1 ? undefined : spans[i + 1][0]).trim());
    const columns = cut(lines[sepIdx - 1]);
    const rows: string[][] = [];
    for (let i = sepIdx + 1; i < lines.length; i++) {
      const l = lines[i];
      if (!l.trim()) continue;
      if (/^\s*\d+\s+(rows?|satır)\b/i.test(l) || /^\s*(no rows selected|satır seçilmedi)/i.test(l)) break;
      // Tekrarlanan başlık/ayırıcı (sayfa sonu) atlanır
      if (/^\s*-{2,}(\s+-{2,})*\s*$/.test(l) || l.trim() === lines[sepIdx - 1].trim()) continue;
      rows.push(cut(l));
    }
    return cap({ format: "text_table", columns, rows });
  }

  const nonEmpty = lines.filter((l) => l.trim() !== "");
  // TSV
  if (nonEmpty.length && nonEmpty[0].includes("\t")) {
    const all = nonEmpty.map((l) => l.split("\t").map((c) => c.trim()));
    return cap({ format: "tsv", columns: all[0], rows: all.slice(1) });
  }
  // CSV (',' veya ';')
  const first = nonEmpty[0] ?? "";
  const delim = count(first, ";") > count(first, ",") ? ";" : count(first, ",") > 0 ? "," : null;
  if (delim && nonEmpty.length >= 1) {
    const all = parseCsv(nonEmpty.join("\n"), delim);
    const width = all[0]?.length ?? 0;
    if (width >= 2 && all.slice(1).every((r) => Math.abs(r.length - width) <= 1)) {
      return cap({ format: "csv", columns: all[0], rows: all.slice(1) });
    }
  }
  return cap({ format: "unknown", columns: [], rows: nonEmpty.map((l) => [l]) });
}

const count = (s: string, c: string) => s.split(c).length - 1;

function parseCsv(s: string, d: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"' && cell.trim() === "") { q = true; cell = ""; }
    else if (ch === d) { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n") { row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows;
}

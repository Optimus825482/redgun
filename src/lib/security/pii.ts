// Kişisel veri maskeleme (saf). Yapıştırılan sorgu sonuçları / metinler LLM'e gitmeden önce maskelenir.

type Kind = "tckn" | "tel" | "eposta" | "iban" | "ad" | "adres" | "protokol";

export function isValidTckn(s: string): boolean {
  if (!/^[1-9]\d{10}$/.test(s)) return false;
  const d = s.split("").map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  const d10 = (((odd * 7 - even) % 10) + 10) % 10;
  if (d10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

/** Kısa sabit hash (FNV-1a) → P-xxxxxx */
function protoHash(v: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < v.length; i++) { h ^= v.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return "P-" + (h >>> 0).toString(16).padStart(8, "0").slice(0, 6);
}

const asciiUpper = (s: string) =>
  s.replace(/[ıİ]/g, "I").replace(/[şŞ]/g, "S").replace(/[ğĞ]/g, "G").replace(/[üÜ]/g, "U")
    .replace(/[öÖ]/g, "O").replace(/[çÇ]/g, "C").toUpperCase();

function columnKind(header: string): Kind | null {
  const h = asciiUpper(header.trim()).replace(/[^A-Z0-9]/g, "");
  if (!h) return null;
  if (/^(HASTA|ANNE|BABA|YAKIN|REFAKATCI|KISI)?(AD|ADI|SOYAD|SOYADI|ADSOYAD|ADSOYADI|ADISOYADI|ISIM|ISIMSOYISIM|NAME|FULLNAME|FIRSTNAME|LASTNAME)$/.test(h)) return "ad";
  if (/ADRES/.test(h)) return "adres";
  if (/PROTOKOL/.test(h)) return "protokol";
  if (/^(TC|TCKN|TCNO|TCKIMLIK|TCKIMLIKNO|KIMLIKNO)$/.test(h)) return "tckn";
  return null;
}

const TOKEN: Record<Kind, string> = {
  tckn: "[TCKN]", tel: "[TEL]", eposta: "[EPOSTA]", iban: "[IBAN]", ad: "[AD]", adres: "[ADRES]", protokol: "",
};

export function maskPII(text: string): { text: string; replacements: number; kinds: Record<string, number> } {
  const kinds: Record<string, number> = {};
  const hit = (k: Kind) => { kinds[k] = (kinds[k] ?? 0) + 1; };
  const valueFor = (k: Kind, v: string) => (k === "protokol" ? protoHash(v.trim()) : TOKEN[k]);

  let out = maskTables(text, (k, v) => { hit(k); return valueFor(k, v); });

  // E-posta
  out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, () => { hit("eposta"); return "[EPOSTA]"; });
  // IBAN (TR: 26 karakter; boşluklu yazım da)
  out = out.replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){4,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g, (m) => {
    const c = m.replace(/ /g, "");
    if (c.startsWith("TR") && c.length !== 26) return m;
    if (c.length < 15 || c.length > 34) return m;
    hit("iban"); return "[IBAN]";
  });
  // TCKN (checksum doğrulamalı)
  out = out.replace(/(?<![\d])[1-9]\d{10}(?!\d)/g, (m) => {
    if (!isValidTckn(m)) return m;
    hit("tckn"); return "[TCKN]";
  });
  // Telefon: +90/0 önekli veya ayraçlı TR numaraları
  out = out.replace(/(?<![\w])(?:\+90[\s-]?|0090[\s-]?)?\(?0?([2-5]\d{2})\)?[\s-]?(\d{3})[\s-]?(\d{2})[\s-]?(\d{2})(?![\w])/g, (m) => {
    const digits = m.replace(/\D/g, "");
    const prefixed = /^(\+90|0090|0)/.test(m.replace(/[\s(]/g, ""));
    const separated = /[\s()-]/.test(m.trim());
    if (!prefixed && !separated) {
      // Çıplak 10 hane: yalnızca 5xx cep numarası kabul
      if (!(digits.length === 10 && digits.startsWith("5"))) return m;
    }
    hit("tel"); return "[TEL]";
  });

  const replacements = Object.values(kinds).reduce((a, b) => a + b, 0);
  return { text: out, replacements, kinds };
}

// ───────── Tablo sütunu bazlı maskeleme ─────────
type Masker = (k: Kind, v: string) => string;

function maskTables(text: string, mask: Masker): string {
  const lines = text.split("\n");
  let i = 0;
  while (i < lines.length) {
    const consumed = tryFixedWidth(lines, i, mask) || tryDelimited(lines, i, mask);
    i += consumed || 1;
  }
  return lines.join("\n");
}

/** SQL Developer / SQL*Plus metin çıktısı: başlık + "---- ----" ayırıcı. */
function tryFixedWidth(lines: string[], i: number, mask: Masker): number {
  const sep = lines[i + 1];
  if (!sep || !/^\s*-{2,}(\s+-{2,})*\s*$/.test(sep) || !lines[i].trim()) return 0;
  const spans: Array<[number, number]> = [];
  const re = /-+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sep))) spans.push([m.index, m.index + m[0].length]);
  const header = lines[i];
  const kinds = spans.map(([a, b], idx) => columnKind(header.slice(a, idx === spans.length - 1 ? undefined : spans[idx + 1][0])));
  let j = i + 2;
  for (; j < lines.length && lines[j].trim() && !/^\d+ (rows?|satır)/i.test(lines[j].trim()); j++) {
    if (!kinds.some(Boolean)) continue;
    let line = lines[j];
    for (let c = spans.length - 1; c >= 0; c--) {
      const k = kinds[c];
      if (!k) continue;
      const start = spans[c][0];
      const end = c === spans.length - 1 ? line.length : Math.max(spans[c][1], spans[c + 1][0] - 1);
      const cell = line.slice(start, end);
      if (!cell.trim() || /^\(?null\)?$/i.test(cell.trim())) continue;
      const rep = mask(k, cell);
      line = line.slice(0, start) + (c === spans.length - 1 ? rep : rep.padEnd(end - start).slice(0, Math.max(end - start, rep.length))) + line.slice(end);
    }
    lines[j] = line;
  }
  return j - i;
}

/** Ayraçlı tablolar: markdown '|', TAB, ';' veya ','. İlk satır başlık olmalı ve hassas bir kolon içermeli. */
function tryDelimited(lines: string[], i: number, mask: Masker): number {
  const header = lines[i];
  const delim = header.includes("|") ? "|" : header.includes("\t") ? "\t" : header.includes(";") ? ";" : header.includes(",") ? "," : null;
  if (!delim) return 0;
  const split = (l: string) => {
    let s = l;
    if (delim === "|") s = s.trim().replace(/^\|/, "").replace(/\|$/, "");
    return s.split(delim);
  };
  const heads = split(header);
  if (heads.length < 2) return 0;
  const kinds = heads.map(columnKind);
  if (!kinds.some(Boolean)) return 0;
  // Başlıklar kısa tanımlayıcı gibi olmalı (cümle değil)
  if (heads.some((h) => h.trim().length > 40)) return 0;
  let j = i + 1;
  for (; j < lines.length; j++) {
    const l = lines[j];
    if (!l.trim() || !l.includes(delim)) break;
    if (delim === "|" && /^\s*\|?\s*:?-{2,}/.test(l)) continue; // markdown ayırıcı
    const cells = split(l);
    let changed = false;
    cells.forEach((cell, c) => {
      const k = kinds[c];
      if (!k || !cell.trim() || /^\(?null\)?$/i.test(cell.trim())) return;
      const quoted = /^\s*".*"\s*$/.test(cell);
      const lead = cell.match(/^\s*/)![0];
      const trail = cell.match(/\s*$/)![0];
      const rep = mask(k, cell.trim().replace(/^"|"$/g, ""));
      cells[c] = lead + (quoted ? `"${rep}"` : rep) + trail;
      changed = true;
    });
    if (changed) {
      lines[j] = delim === "|"
        ? `${l.trimStart().startsWith("|") ? "|" : ""}${cells.join("|")}${l.trimEnd().endsWith("|") ? "|" : ""}`
        : cells.join(delim);
    }
  }
  return j - i;
}

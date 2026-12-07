// Belge parçalama (saf): başlık/paragraf bazlı ~3200 karakter parça, ~400 karakter örtüşme.

export type Chunk = { ord: number; section: string | null; content: string };

const TARGET = 3200;
const OVERLAP = 400;

/** HTML'den çıkarılmış gürültülü metni temizler: \r, boş/tek '|' satırları, "hücre |" satır gruplarını tek satıra çevirir. */
export function cleanText(raw: string): string {
  const lines = raw.replace(/\r\n?/g, "\n").replace(/\s*PAGEREF _Toc\d+ \\h\s*/g, " ").replace(/\u00a0/g, " ").split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim());
  const blocks: string[][] = [[]];
  for (const l of lines) {
    if (l === "" || l === "|") { if (blocks[blocks.length - 1].length) blocks.push([]); continue; }
    blocks[blocks.length - 1].push(l);
  }
  return blocks
    .filter((b) => b.length)
    .map((b) => (b.length > 1 && b.every((l) => l.endsWith("|"))
      ? b.map((l) => l.replace(/\s*\|$/, "")).join(" | ")
      : b.join("\n")))
    .join("\n\n");
}

export function isHeading(line: string, markdown = false): boolean {
  const l = line.trim();
  if (!l || l.length > 90) return false;
  if (/^#{1,6}\s+\S/.test(l)) return true;
  if (markdown) return false;
  if (/[()=<>*'"]/.test(l) && !/^\d/.test(l)) return false;
  if (/[.:;,]$/.test(l) || l.includes("|")) return false;
  if (/^\d+(\.\d+)*[.)]?\s*[A-Za-zÇĞİÖŞÜçğıöşü]/.test(l) && l.length <= 80) return true;
  const letters = l.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, "");
  return letters.length >= 4 && letters === letters.toLocaleUpperCase("tr-TR") && l.split(/\s+/).length <= 10;
}

const headingText = (l: string) => l.trim().replace(/^#{1,6}\s+/, "").slice(0, 200);

export function chunkText(raw: string, opts: { target?: number; overlap?: number } = {}): Chunk[] {
  const target = opts.target ?? TARGET;
  const overlap = opts.overlap ?? OVERLAP;
  const text = cleanText(raw);
  const md = /^#{1,6}\s+\S/m.test(text);
  // Birimler: paragraf + o andaki başlık
  type Unit = { text: string; heading: string | null; isHead: boolean };
  const units: Unit[] = [];
  let heading: string | null = null;
  for (const para of text.split(/\n{2,}/)) {
    const lines = para.split("\n");
    let buf: string[] = [];
    const flush = () => { if (buf.join("").trim()) { units.push({ text: buf.join("\n"), heading, isHead: false }); } buf = []; };
    for (const l of lines) {
      if (isHeading(l, md)) { flush(); heading = headingText(l); units.push({ text: l, heading, isHead: true }); }
      else buf.push(l);
    }
    flush();
  }
  // Çok uzun paragrafları böl
  const pieces: Unit[] = [];
  for (const u of units) {
    if (u.text.length <= target) { pieces.push(u); continue; }
    const sentences = u.text.match(/[^.!?\n]+[.!?]*\s*|\n/g) ?? [u.text];
    let cur = "";
    for (const s of sentences) {
      if (cur.length + s.length > target && cur) { pieces.push({ ...u, text: cur.trim() }); cur = ""; }
      if (s.length > target) { for (let i = 0; i < s.length; i += target) pieces.push({ ...u, text: s.slice(i, i + target) }); continue; }
      cur += s;
    }
    if (cur.trim()) pieces.push({ ...u, text: cur.trim() });
  }

  const chunks: Chunk[] = [];
  let cur: string[] = [];
  let curLen = 0;
  let section: string | null = null;
  let hasBody = false;
  const emit = () => {
    if (!hasBody) return;
    const content = cur.join("\n\n").trim();
    chunks.push({ ord: chunks.length, section, content });
    // Örtüşme: son ~overlap karakter (kelime sınırından)
    let tail = content.slice(-overlap);
    const sp = tail.search(/\s/);
    if (content.length > overlap && sp > 0) tail = tail.slice(sp + 1);
    cur = content.length > overlap ? [tail] : [];
    curLen = cur.join("").length;
    hasBody = false;
  };
  for (const p of pieces) {
    // Yeni başlık geldiğinde parça yeterince doluysa başlıktan böl
    if (p.isHead && hasBody && curLen > target / 2) { emit(); cur = []; curLen = 0; }
    if (curLen + p.text.length > target && hasBody) emit();
    if (!hasBody) section = p.isHead ? headingText(p.text) : p.heading;
    cur.push(p.text);
    curLen += p.text.length + 2;
    if (!p.isHead) hasBody = true;
  }
  if (hasBody) {
    const content = cur.join("\n\n").trim();
    chunks.push({ ord: chunks.length, section, content });
  }
  return chunks;
}

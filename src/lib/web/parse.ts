// Saf yardımcılar: HTML → metin, DuckDuckGo sonuç ayrıştırma, özel IP denetimi (test edilebilir).
import type { WebResult } from "@/lib/ai/contracts";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", "#x27": "'", "#x2F": "/", ndash: "–", mdash: "—", hellip: "…", laquo: "«", raquo: "»" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+\d*);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e] ?? ENTITIES[e.toLowerCase()] ?? m;
  });
}

export const stripTags = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

/** DuckDuckGo yönlendirme bağlantısından gerçek adresi çıkarır. */
function ddgUrl(href: string): string | null {
  const h = decodeEntities(href);
  const m = /[?&]uddg=([^&]+)/.exec(h);
  const url = m ? decodeURIComponent(m[1]) : h.startsWith("//") ? "https:" + h : h;
  if (!/^https?:\/\//i.test(url)) return null;
  if (/^https?:\/\/(?:[^/]*\.)?duckduckgo\.com\/(?:y\.js|l\/)/i.test(url)) return null; // reklam
  return url;
}

/** html.duckduckgo.com/html sonuç sayfası. */
export function parseDuckDuckGoHtml(html: string, count = 5): WebResult[] {
  const out: WebResult[] = [];
  const blocks = html.split(/<div[^>]+class="[^"]*\bresult\b[^"]*"/i).slice(1);
  for (const b of blocks) {
    if (/result--ad\b/.test(b.slice(0, 200))) continue;
    const a = /<a[^>]+class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(b)
      ?? /<a[^>]+href="([^"]+)"[^>]*class="[^"]*result__a[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(b);
    if (!a) continue;
    const url = ddgUrl(a[1]);
    if (!url || out.some((r) => r.url === url)) continue;
    const sn = /class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/i.exec(b);
    out.push({ title: stripTags(a[2]), url, snippet: sn ? stripTags(sn[1]).slice(0, 500) : "" });
    if (out.length >= count) break;
  }
  return out;
}

/** lite.duckduckgo.com/lite sonuç sayfası (yedek). */
export function parseDuckDuckGoLite(html: string, count = 5): WebResult[] {
  const out: WebResult[] = [];
  const re = /<a[^>]+href="([^"]+)"[^>]*class=['"]result-link['"][^>]*>([\s\S]*?)<\/a>|<a[^>]+class=['"]result-link['"][^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const url = ddgUrl(m[1] ?? m[3]);
    if (!url || out.some((r) => r.url === url)) continue;
    const rest = html.slice(m.index, m.index + 3000);
    const sn = /class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/i.exec(rest);
    out.push({ title: stripTags(m[2] ?? m[4]), url, snippet: sn ? stripTags(sn[1]).slice(0, 500) : "" });
    if (out.length >= count) break;
  }
  return out;
}

/** HTML sayfasını okunabilir düz metne çevirir (başlıklar, listeler, paragraflar korunur). */
export function htmlToText(html: string): { title: string; text: string } {
  const title = stripTags(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  let body = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg|template|iframe|canvas|form|select|button)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<(nav|footer|aside)\b[\s\S]*?<\/\1>/gi, "");
  const main = /<(article|main)\b[^>]*>([\s\S]*)<\/\1>/i.exec(body);
  if (main && stripTags(main[2]).length > 400) body = main[2];
  else body = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(body)?.[1] ?? body;
  body = body.replace(/<header\b[\s\S]*?<\/header>/gi, (h) => (stripTags(h).length > 300 ? h : ""));

  const text = body
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, l: string, t: string) => `\n\n${"#".repeat(Math.min(Number(l) + 1, 4))} ${stripTags(t)}\n\n`)
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_m, c: string) => `\n\n\`\`\`\n${decodeEntities(c.replace(/<[^>]+>/g, ""))}\n\`\`\`\n\n`)
    .replace(/<(td|th)\b[^>]*>/gi, " | ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|tr|table|ul|ol|dl|dd|dt|blockquote|figure|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .split("```")
    .map((seg, i) => (i % 2 ? seg : decodeEntities(seg).replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n")))
    .join("```")
    .trim();
  return { title, text };
}

/** Sunucu içi/özel ağ adresi mi? (SSRF koruması) */
export function isPrivateAddress(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(v);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  return v === "::" || v === "::1" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith("::ffff:") || v.startsWith("64:ff9b:");
}

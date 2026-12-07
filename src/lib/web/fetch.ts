import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { decrypt } from "@/lib/security/crypto";
import { htmlToText, isPrivateAddress } from "./parse";
import { BROWSER_UA } from "./search";

export type FetchedPage = { url: string; title: string; text: string; truncated: boolean; via: "direct" | "jina" };

const MAX_BYTES = 4 * 1024 * 1024;

async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("Geçersiz adres"); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Yalnızca http/https adresleri okunabilir");
  if (u.username || u.password) throw new Error("Kimlik bilgisi içeren adresler okunamaz");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.local|.*\.internal|.*\.lan)$/i.test(host) || !host.includes(".") && !isIP(host)) throw new Error("İç ağ adresleri okunamaz");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => { throw new Error(`Alan adı çözümlenemedi: ${host}`); });
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new Error("İç ağ adresleri okunamaz");
  return u;
}

async function readLimited(res: Response): Promise<Buffer> {
  const reader = res.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) { await reader.cancel(); break; }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

function decode(buf: Buffer, contentType: string): string {
  const cs = /charset=([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.subarray(0, 4096).toString("latin1"))?.[1] ?? "utf-8";
  try { return new TextDecoder(cs.toLowerCase()).decode(buf); } catch { return buf.toString("utf8"); }
}

async function direct(url: string): Promise<Omit<FetchedPage, "truncated" | "via">> {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    const u = await assertPublicUrl(current);
    const res = await fetch(u, {
      redirect: "manual",
      headers: { "user-agent": BROWSER_UA, accept: "text/html,application/xhtml+xml,text/plain,application/json,application/pdf;q=0.9,*/*;q=0.5", "accept-language": "tr-TR,tr;q=0.9,en;q=0.8" },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location")!, u).toString();
      continue;
    }
    if (!res.ok) throw new Error(`Sayfa açılamadı (HTTP ${res.status})`);
    const ct = res.headers.get("content-type") ?? "";
    const buf = await readLimited(res);
    if (/application\/pdf/i.test(ct) || buf.subarray(0, 5).toString() === "%PDF-") {
      const { extractText } = await import("unpdf");
      const { text } = await extractText(new Uint8Array(buf), { mergePages: true });
      return { url: u.toString(), title: decodeURIComponent(u.pathname.split("/").pop() || u.hostname), text: String(text).trim() };
    }
    const body = decode(buf, ct);
    if (/html|xml/i.test(ct) || /^\s*</.test(body)) {
      const { title, text } = htmlToText(body);
      return { url: u.toString(), title, text };
    }
    if (/^(text\/|application\/(json|javascript))/i.test(ct) || !ct) return { url: u.toString(), title: u.hostname + u.pathname, text: body.trim() };
    throw new Error(`Desteklenmeyen içerik türü: ${ct.split(";")[0]}`);
  }
  throw new Error("Çok fazla yönlendirme");
}

/** Jina Reader: JS ile oluşan ya da botları engelleyen sayfalar için yedek (anahtarsız da çalışır, sınırlı). */
async function viaJina(url: string): Promise<Omit<FetchedPage, "truncated" | "via">> {
  await assertPublicUrl(url);
  const [p] = await db.select().from(schema.searchProviders)
    .where(and(eq(schema.searchProviders.kind, "jina"), eq(schema.searchProviders.active, true))).limit(1);
  const key = p?.apiKeyEnc ? decrypt(p.apiKeyEnc) : "";
  const res = await fetch(`https://r.jina.ai/${url}`, {
    headers: { accept: "application/json", "X-Return-Format": "markdown", ...(key ? { authorization: `Bearer ${key}` } : {}) },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Jina Reader hatası ${res.status}`);
  const j = (await res.json()) as { data?: { title?: string; url?: string; content?: string } };
  return { url: j.data?.url ?? url, title: j.data?.title ?? url, text: (j.data?.content ?? "").trim() };
}

export async function fetchPage(url: string, maxChars = 12_000): Promise<FetchedPage> {
  let page: Omit<FetchedPage, "truncated" | "via"> | null = null;
  let via: FetchedPage["via"] = "direct";
  let err: unknown = null;
  try { page = await direct(url); } catch (e) { err = e; }
  const blocked = err instanceof Error && /İç ağ|Yalnızca http|Geçersiz adres|Kimlik bilgisi/.test(err.message);
  if (!blocked && (!page || page.text.length < 300)) {
    try {
      const j = await viaJina(url);
      if (j.text.length > (page?.text.length ?? 0)) { page = j; via = "jina"; }
    } catch (e) { if (!page) err = e; }
  }
  if (!page) throw err instanceof Error ? err : new Error("Sayfa okunamadı");
  const truncated = page.text.length > maxChars;
  return { ...page, text: truncated ? page.text.slice(0, maxChars) + "\n\n[… metin kısaltıldı]" : page.text, truncated, via };
}

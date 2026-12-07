import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { decrypt } from "@/lib/security/crypto";
import type { WebResult } from "@/lib/ai/contracts";
import { SEARCH_PROVIDERS, type SearchKind } from "./providers";
import { parseDuckDuckGoHtml, parseDuckDuckGoLite, stripTags } from "./parse";

export const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const T = () => AbortSignal.timeout(20_000);

async function json<J>(res: Response, label: string): Promise<J> {
  if (!res.ok) throw new Error(`${label} hatası ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return (await res.json()) as J;
}

async function duckduckgo(query: string, count: number): Promise<WebResult[]> {
  const headers = { "user-agent": BROWSER_UA, "accept-language": "tr-TR,tr;q=0.9,en;q=0.8", "content-type": "application/x-www-form-urlencoded" };
  const body = new URLSearchParams({ q: query, kl: "tr-tr" }).toString();
  try {
    const res = await fetch("https://html.duckduckgo.com/html/", { method: "POST", headers, body, signal: T() });
    if (res.ok) {
      const r = parseDuckDuckGoHtml(await res.text(), count);
      if (r.length) return r;
    }
  } catch { /* lite sürümü dene */ }
  const res = await fetch("https://lite.duckduckgo.com/lite/", { method: "POST", headers, body, signal: T() });
  if (!res.ok) throw new Error(`DuckDuckGo hatası ${res.status}`);
  const r = parseDuckDuckGoLite(await res.text(), count);
  if (!r.length) throw new Error("DuckDuckGo sonuç döndürmedi (geçici sınırlama olabilir)");
  return r;
}

export async function searchWith(p: { kind: SearchKind; key?: string | null; baseUrl?: string | null }, query: string, count = 5): Promise<WebResult[]> {
  const key = p.key ?? "";
  switch (p.kind) {
    case "duckduckgo":
      return duckduckgo(query, count);
    case "searxng": {
      if (!p.baseUrl) throw new Error("SearXNG adresi tanımlı değil");
      const u = new URL("search", p.baseUrl.replace(/\/?$/, "/"));
      u.search = new URLSearchParams({ q: query, format: "json", language: "tr", safesearch: "0" }).toString();
      const j = await json<{ results?: Array<{ title: string; url: string; content?: string }> }>(
        await fetch(u, { headers: { accept: "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, signal: T() }), "SearXNG");
      return (j.results ?? []).slice(0, count).map((r) => ({ title: r.title, url: r.url, snippet: (r.content ?? "").slice(0, 500) }));
    }
    case "tavily": {
      const j = await json<{ results?: Array<{ title: string; url: string; content: string }> }>(await fetch("https://api.tavily.com/search", {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ query, max_results: count, search_depth: "basic" }), signal: T(),
      }), "Tavily");
      return (j.results ?? []).map((r) => ({ title: r.title, url: r.url, snippet: r.content.slice(0, 500) }));
    }
    case "brave": {
      const j = await json<{ web?: { results?: Array<{ title: string; url: string; description?: string }> } }>(await fetch(
        `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`,
        { headers: { accept: "application/json", "X-Subscription-Token": key }, signal: T() }), "Brave");
      return (j.web?.results ?? []).map((r) => ({ title: stripTags(r.title), url: r.url, snippet: stripTags(r.description ?? "").slice(0, 500) }));
    }
    case "exa": {
      const j = await json<{ results?: Array<{ title?: string; url: string; text?: string; highlights?: string[] }> }>(await fetch("https://api.exa.ai/search", {
        method: "POST", headers: { "content-type": "application/json", "x-api-key": key },
        body: JSON.stringify({ query, numResults: count, contents: { text: { maxCharacters: 600 } } }), signal: T(),
      }), "Exa");
      return (j.results ?? []).map((r) => ({ title: r.title ?? r.url, url: r.url, snippet: (r.highlights?.join(" … ") || r.text || "").slice(0, 500) }));
    }
    case "serper": {
      const j = await json<{ organic?: Array<{ title: string; link: string; snippet?: string }> }>(await fetch("https://google.serper.dev/search", {
        method: "POST", headers: { "content-type": "application/json", "X-API-KEY": key },
        body: JSON.stringify({ q: query, num: count, gl: "tr", hl: "tr" }), signal: T(),
      }), "Serper");
      return (j.organic ?? []).slice(0, count).map((r) => ({ title: r.title, url: r.link, snippet: (r.snippet ?? "").slice(0, 500) }));
    }
    case "jina": {
      const j = await json<{ data?: Array<{ title: string; url: string; description?: string; content?: string }> }>(await fetch(
        `https://s.jina.ai/?q=${encodeURIComponent(query)}`,
        { headers: { accept: "application/json", authorization: `Bearer ${key}`, "X-Respond-With": "no-content" }, signal: T() }), "Jina");
      return (j.data ?? []).slice(0, count).map((r) => ({ title: r.title, url: r.url, snippet: (r.description || r.content || "").slice(0, 500) }));
    }
  }
}

/** Etkin sağlayıcıları öncelik sırasıyla dener; hepsi başarısız olursa anahtarsız DuckDuckGo'ya düşer. */
export async function webSearch(query: string, count = 5): Promise<{ provider: string; results: WebResult[] }> {
  const rows = await db.select().from(schema.searchProviders).where(eq(schema.searchProviders.active, true))
    .orderBy(asc(schema.searchProviders.priority), asc(schema.searchProviders.id));
  const errors: string[] = [];
  const chain = rows.map((r) => ({ kind: r.kind as SearchKind, baseUrl: r.baseUrl, enc: r.apiKeyEnc }));
  if (!chain.some((c) => c.kind === "duckduckgo")) chain.push({ kind: "duckduckgo", baseUrl: null, enc: null });
  for (const c of chain) {
    if (!SEARCH_PROVIDERS[c.kind]) continue;
    try {
      const results = await searchWith({ kind: c.kind, baseUrl: c.baseUrl, key: c.enc ? decrypt(c.enc) : null }, query, count);
      if (results.length) return { provider: SEARCH_PROVIDERS[c.kind].label, results };
      errors.push(`${SEARCH_PROVIDERS[c.kind].label}: sonuç yok`);
    } catch (e) {
      errors.push(`${SEARCH_PROVIDERS[c.kind].label}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new Error("Web araması yapılamadı. " + errors.join(" · "));
}

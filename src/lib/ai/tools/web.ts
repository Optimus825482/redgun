import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { decrypt } from "@/lib/security/crypto";
import type { WebResult } from "@/lib/ai/contracts";

const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'").trim();

export async function webSearch(query: string, count = 5): Promise<WebResult[]> {
  const [p] = await db.select().from(schema.searchProviders).where(eq(schema.searchProviders.active, true))
    .orderBy(desc(schema.searchProviders.id)).limit(1);
  if (!p) throw new Error("Web arama sağlayıcısı tanımlı değil. Ayarlar → Web Arama'dan Tavily veya Brave anahtarı ekleyin.");
  const key = decrypt(p.apiKeyEnc);
  if (p.kind === "tavily") {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ query, max_results: count, search_depth: "basic" }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Tavily hatası ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const j = (await res.json()) as { results?: Array<{ title: string; url: string; content: string }> };
    return (j.results ?? []).map((r) => ({ title: r.title, url: r.url, snippet: r.content.slice(0, 500) }));
  }
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`;
  const res = await fetch(url, { headers: { accept: "application/json", "X-Subscription-Token": key }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Brave hatası ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = (await res.json()) as { web?: { results?: Array<{ title: string; url: string; description?: string }> } };
  return (j.web?.results ?? []).map((r) => ({ title: strip(r.title), url: r.url, snippet: strip(r.description ?? "").slice(0, 500) }));
}

export const webSearchTool = tool({
  description: "İnternette arama yapar. Yalnızca bilgi tabanı ve hafızada bulunamayan konularda kullan; sonuçları [Web: alan.adı] etiketiyle an, kesinlik iddia etme.",
  inputSchema: z.object({ query: z.string().describe("Arama ifadesi") }),
  execute: async ({ query }): Promise<WebResult[]> => webSearch(query, 5),
});

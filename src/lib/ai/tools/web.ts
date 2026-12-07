import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { WebFetchOutput, WebSearchOutput } from "@/lib/ai/contracts";
import { webSearch } from "@/lib/web/search";
import { fetchPage } from "@/lib/web/fetch";

export const webSearchTool = tool({
  description:
    "İnternette arama yapar (ayarlı sağlayıcılar sırayla, olmazsa ücretsiz DuckDuckGo). Yalnızca bilgi tabanı ve hafızada bulunamayan konularda kullan. " +
    "Kısa özetler yetmezse en uygun 1-2 sonucu web_fetch ile oku. Sonuçları [Web: alan.adı] etiketiyle an, kesinlik iddia etme.",
  inputSchema: z.object({
    query: z.string().min(2).describe("Arama ifadesi; hata kodlarında kodu aynen yaz"),
    count: z.number().int().min(1).max(10).optional().describe("Sonuç sayısı (varsayılan 5)"),
  }),
  execute: async ({ query, count }): Promise<WebSearchOutput> => webSearch(query, count ?? 5),
});

export const webFetchTool = tool({
  description:
    "Bir web sayfasını (HTML, PDF, düz metin) açıp okunabilir metne çevirir. web_search sonucundaki ya da Tamer'in verdiği bir adresi ayrıntılı okumak için kullan. " +
    "İç ağ adresleri okunamaz. Bilgiyi [Web: alan.adı] etiketiyle an.",
  inputSchema: z.object({
    url: z.string().url().describe("Okunacak tam adres (https://…)"),
    maxChars: z.number().int().min(1000).max(30000).optional().describe("En fazla karakter (varsayılan 12000)"),
  }),
  execute: async ({ url, maxChars }): Promise<WebFetchOutput> => fetchPage(url, maxChars ?? 12_000),
});

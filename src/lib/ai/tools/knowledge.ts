import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { kbSearch } from "@/lib/kb/search";
import { getTableDetail, searchTables } from "@/lib/karmed/schema";
import { lookupC4Code } from "@/lib/karmed/c4";

type KbHit = { chunkId: number; documentId: number; documentTitle: string; section: string | null; content: string; score: number };

export const kbSearchTool = tool({
  description: "Karmed bilgi tabanında (kılavuzlar, raporlar, yüklenen belgeler) arama yapar. Karmed'a dair her iddiadan önce kullan; sonuçları [KB: belge başlığı / bölüm] etiketiyle an.",
  inputSchema: z.object({
    query: z.string().describe("Türkçe arama ifadesi"),
    k: z.number().int().min(1).max(10).optional().describe("Sonuç sayısı (varsayılan 6)"),
  }),
  execute: async ({ query, k }) => {
    const r = await kbSearch(query, k ?? 6);
    if (!r.length) return { results: [], note: "Bilgi tabanında sonuç yok." };
    return { results: r.map((x: KbHit) => ({ ...x, content: x.content.slice(0, 1800), tag: `[KB: ${x.documentTitle}${x.section ? ` / ${x.section}` : ""}]` })) };
  },
});

export const schemaLookupTool = tool({
  description: "Karmed Oracle şema kataloğunda tablo arar veya bir tablonun kolon/ilişki ayrıntısını getirir. Bir tablo/kolon adını kullanmadan önce mutlaka doğrula. Detay için `table` ver; doğal dil araması için `query` ver.",
  inputSchema: z.object({
    query: z.string().optional().describe("Doğal dilde arama (ör. 'hastanın yatış tarihi')"),
    table: z.string().optional().describe("Tam tablo adı (ör. AMELIYAT_LISTESI) — kolon ve ilişki detayı için"),
  }),
  execute: async ({ query, table }) => {
    if (table) {
      const d = await getTableDetail(table.trim().toUpperCase());
      if (d) return { detail: d, tag: `[Şema: ${d.tableName}]` };
      const alt = await searchTables(table, 8);
      return { detail: null, note: `"${table}" katalogda yok. Benzer tablolar aşağıda.`, tables: alt };
    }
    if (!query?.trim()) return { error: "query veya table verilmeli." };
    const tables = await searchTables(query, 10);
    return { tables, note: tables.length ? "Detay için table parametresiyle tekrar çağır." : "Katalogda eşleşen tablo yok." };
  },
});

export const errorCodeLookupTool = tool({
  description: "C4 Server hata kodunun anlamını ve yapılacak işlemi yapısal tablodan kesin olarak getirir (ör. -7). Kodu tahmin etme, bu aracı kullan; sonucu [C4] etiketiyle an.",
  inputSchema: z.object({ code: z.string().describe("Hata kodu, ör. '-7'") }),
  execute: async ({ code }) => {
    const r = await lookupC4Code(code.trim());
    return r ? { found: true, ...r } : { found: false, note: `C4 hata kodu tablosunda "${code}" yok. KB veya web araması dene.` };
  },
});

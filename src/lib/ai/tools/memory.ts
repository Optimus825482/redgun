import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { recall, searchIncidents } from "@/lib/memory/recall";
import { draftIncident } from "@/lib/memory/extract";
import type { IncidentDraft, RecallHit } from "@/lib/ai/contracts";

export const memoryRecallTool = (conversationId: string) => tool({
  description: "Geçmiş sohbetler, arıza kayıtları, öğrenilmiş bilgiler ve prosedürlerde hibrit arama yapar. 'Daha önce konuşmuştuk', 'geçen sefer' gibi durumlarda kullan. Sonuçları [Hafıza] veya [Arıza #n] etiketiyle an.",
  inputSchema: z.object({ query: z.string().describe("Aranacak konu") }),
  execute: async ({ query }): Promise<RecallHit[]> => (await recall(query, { conversationId, budgetChars: 8000 })).hits,
});

export const incidentSearchTool = tool({
  description: "Geçmiş arıza kayıtlarında arama yapar (belirti, modül, hata kodu, kök neden, çözüm). Yeni bir arızada önce bunu kullan; eşleşme varsa 'Tamer, bunu <tarih>'de yaşadık (Arıza #n)' diye hatırlat.",
  inputSchema: z.object({ query: z.string().describe("Belirti, hata kodu veya modül") }),
  execute: async ({ query }): Promise<RecallHit[]> => searchIncidents(query, 8),
});

export const saveIncidentTool = (conversationId: string) => tool({
  description: "Bu sohbetten arıza kaydı TASLAĞI oluşturur (Tamer arayüzde düzeltip onaylar). Bir arıza çözüldüğünde veya Tamer kaydetmek istediğinde kullan.",
  inputSchema: z.object({ note: z.string().optional().describe("İsteğe bağlı kısa not") }),
  execute: async (): Promise<IncidentDraft> => draftIncident(conversationId),
});

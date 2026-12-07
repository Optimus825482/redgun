import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createAnthropic } from "@ai-sdk/anthropic";
import { wrapLanguageModel, type LanguageModel } from "ai";
import { textToolCallMiddleware } from "./text-tool-calls";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { decrypt } from "@/lib/security/crypto";

export type ModelRole = "chat" | "vision" | "fast" | "fallback" | "stt";
export type ProviderRow = typeof schema.llmProviders.$inferSelect;
export type ModelRow = typeof schema.llmModels.$inferSelect;

/** Sağlayıcı satırından AI SDK dil modeli üretir. kind: 'openai' (OpenAI-uyumlu) | 'anthropic'. */
export function buildLanguageModel(p: Pick<ProviderRow, "kind" | "baseUrl" | "apiKeyEnc" | "name">, modelName: string, plainKey?: string): LanguageModel {
  const apiKey = plainKey ?? decrypt(p.apiKeyEnc);
  const baseURL = p.baseUrl.replace(/\/+$/, "");
  const model = p.kind === "anthropic"
    ? createAnthropic({ baseURL, apiKey })(modelName)
    : createOpenAICompatible({ name: p.name || "provider", baseURL, apiKey, includeUsage: true }).chatModel(modelName);
  // Metin olarak yazılmış araç çağrılarını gerçek çağrıya çevir (yerel araç desteği zayıf modeller için)
  return wrapLanguageModel({ model, middleware: textToolCallMiddleware });
}

export type ResolvedModel = { model: LanguageModel; row: ModelRow; provider: ProviderRow };

/** Rol için atanmış modeli döndürür. Atanmamışsa: vision/fast/fallback → chat'e düşer. Hiç yoksa null. */
export async function getModelForRole(role: ModelRole): Promise<ResolvedModel | null> {
  const order: ModelRole[] = role === "chat" || role === "stt" ? [role] : [role, "chat"];
  for (const r of order) {
    const rows = await db
      .select({ m: schema.llmModels, p: schema.llmProviders })
      .from(schema.modelRoles)
      .innerJoin(schema.llmModels, eq(schema.modelRoles.modelId, schema.llmModels.id))
      .innerJoin(schema.llmProviders, eq(schema.llmModels.providerId, schema.llmProviders.id))
      .where(eq(schema.modelRoles.role, r));
    const hit = rows.find((x) => x.p.enabled);
    if (hit) return { model: buildLanguageModel(hit.p, hit.m.modelName), row: hit.m, provider: hit.p };
  }
  return null;
}

import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { decrypt, maskKey } from "@/lib/security/crypto";
import { ProvidersSettings, type ProviderDto } from "@/components/settings/providers-settings";

export const metadata: Metadata = { title: "Ayarlar · LLM Sağlayıcıları" };
export const dynamic = "force-dynamic";

function mask(enc: string) { try { return maskKey(decrypt(enc)); } catch { return "••••"; } }

export default async function Page() {
  const [ps, ms] = await Promise.all([
    db.select().from(schema.llmProviders).orderBy(asc(schema.llmProviders.id)),
    db.select().from(schema.llmModels).orderBy(asc(schema.llmModels.id)),
  ]);
  const data: ProviderDto[] = ps.map((p) => ({
    id: p.id, name: p.name, kind: p.kind, baseUrl: p.baseUrl, enabled: p.enabled, keyMasked: mask(p.apiKeyEnc),
    models: ms.filter((m) => m.providerId === p.id).map((m) => ({
      id: m.id, providerId: m.providerId, modelName: m.modelName, label: m.label, capabilities: m.capabilities, contextWindow: m.contextWindow,
      lastTestAt: m.lastTestAt?.toISOString() ?? null, lastTestOk: m.lastTestOk, lastTestMessage: m.lastTestMessage,
    })),
  }));
  return <ProvidersSettings providers={data} />;
}

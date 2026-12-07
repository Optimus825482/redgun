import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { decrypt, maskKey } from "@/lib/security/crypto";
import { pendingEmbeddingJobs } from "@/lib/embed/worker";
import { EmbeddingSettings } from "@/components/settings/embedding-settings";

export const metadata: Metadata = { title: "Ayarlar · Embedding" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const [[p], ms, pending] = await Promise.all([
    db.select().from(schema.embeddingProviders).orderBy(asc(schema.embeddingProviders.id)).limit(1),
    db.select().from(schema.embeddingModels).orderBy(asc(schema.embeddingModels.id)),
    pendingEmbeddingJobs(),
  ]);
  let keyMasked = "••••";
  try { if (p) keyMasked = maskKey(decrypt(p.apiKeyEnc)); } catch {}
  return (
    <EmbeddingSettings
      provider={p ? { kind: p.kind, baseUrl: p.baseUrl, keyMasked } : null}
      models={ms.map((m) => ({ id: m.id, modelName: m.modelName, dimensions: m.dimensions, kind: m.kind, active: m.active, lastTestAt: m.lastTestAt?.toISOString() ?? null, lastTestOk: m.lastTestOk, lastTestMessage: m.lastTestMessage }))}
      pending={pending}
    />
  );
}

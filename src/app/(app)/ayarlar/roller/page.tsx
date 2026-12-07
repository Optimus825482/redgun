import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { RolesSettings } from "@/components/settings/roles-settings";

export const metadata: Metadata = { title: "Ayarlar · Model Rolleri" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const [ms, rs] = await Promise.all([
    db.select({ m: schema.llmModels, p: schema.llmProviders }).from(schema.llmModels).innerJoin(schema.llmProviders, eq(schema.llmModels.providerId, schema.llmProviders.id)),
    db.select().from(schema.modelRoles),
  ]);
  return (
    <RolesSettings
      models={ms.map(({ m, p }) => ({ id: m.id, label: m.label || m.modelName, provider: p.name, stt: !!m.capabilities.stt, lastTestOk: m.lastTestOk }))}
      roles={Object.fromEntries(rs.map((r) => [r.role, r.modelId]))}
    />
  );
}

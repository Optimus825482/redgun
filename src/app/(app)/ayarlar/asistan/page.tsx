import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { getSettings } from "@/lib/settings";
import { AssistantSettings } from "@/components/settings/assistant-settings";

export const metadata: Metadata = { title: "Ayarlar · Asistan" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await getSettings();
  const rows = await db.select().from(schema.soulVersions).orderBy(desc(schema.soulVersions.id)).limit(30);
  const active = rows.find((r) => r.active);
  return (
    <AssistantSettings
      name={s.assistantName} length={s.responseLength} profile={s.userProfile} soul={active?.content ?? ""}
      versions={rows.map((r) => ({ id: r.id, active: r.active, note: r.note, createdAt: r.createdAt.toISOString() }))}
    />
  );
}

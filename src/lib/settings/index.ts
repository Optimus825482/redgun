import "server-only";
import { eq, desc } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";

export type AppSettings = typeof schema.appSettings.$inferSelect;

export async function getSettings(): Promise<AppSettings> {
  const [s] = await db.select().from(schema.appSettings).where(eq(schema.appSettings.id, 1));
  if (!s) throw new Error("Ayarlar bulunamadı — `npm run seed` çalıştırın");
  return s;
}

/** Aktif SOUL metni; {{asistan_adi}} yer tutucusu doldurulmuş olarak. */
export async function getActiveSoul(assistantName?: string): Promise<{ id: number; content: string; raw: string }> {
  const name = assistantName ?? (await getSettings()).assistantName;
  const [s] = await db.select().from(schema.soulVersions).where(eq(schema.soulVersions.active, true)).orderBy(desc(schema.soulVersions.id)).limit(1);
  const raw = s?.content ?? "";
  return { id: s?.id ?? 0, raw, content: raw.replaceAll("{{asistan_adi}}", name) };
}

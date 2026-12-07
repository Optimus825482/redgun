import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { decrypt, maskKey } from "@/lib/security/crypto";
import { SearchSettings } from "@/components/settings/search-settings";

export const metadata: Metadata = { title: "Ayarlar · Web Arama" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const [p] = await db.select().from(schema.searchProviders).orderBy(asc(schema.searchProviders.id)).limit(1);
  let keyMasked = "••••";
  try { if (p) keyMasked = maskKey(decrypt(p.apiKeyEnc)); } catch {}
  return <SearchSettings initial={p ? { kind: p.kind, active: p.active, keyMasked } : null} />;
}

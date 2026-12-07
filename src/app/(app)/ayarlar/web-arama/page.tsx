import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { decrypt, maskKey } from "@/lib/security/crypto";
import { SearchSettings } from "@/components/settings/search-settings";
import { SEARCH_PROVIDERS, type SearchKind, type SearchProviderItem } from "@/lib/web/providers";

export const metadata: Metadata = { title: "Ayarlar · Web Arama" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const rows = await db.select().from(schema.searchProviders).orderBy(asc(schema.searchProviders.priority), asc(schema.searchProviders.id));
  const providers: SearchProviderItem[] = rows
    .filter((r) => r.kind in SEARCH_PROVIDERS)
    .map((r) => {
      let keyMasked: string | null = null;
      if (r.apiKeyEnc) { try { keyMasked = maskKey(decrypt(r.apiKeyEnc)); } catch { keyMasked = "••••"; } }
      return { id: r.id, kind: r.kind as SearchKind, baseUrl: r.baseUrl, active: r.active, priority: r.priority, keyMasked };
    });
  return <SearchSettings providers={providers} />;
}

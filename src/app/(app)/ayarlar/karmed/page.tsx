import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import { KarmedSettings } from "@/components/settings/karmed-settings";

export const metadata: Metadata = { title: "Ayarlar · Karmed" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await getSettings();
  return <KarmedSettings oracleVersion={s.oracleVersion} schemaOwner={s.schemaOwner} dbPrivilege={s.dbPrivilege} />;
}

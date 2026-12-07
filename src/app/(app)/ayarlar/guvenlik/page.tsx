import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import { SecuritySettings } from "@/components/settings/security-settings";

export const metadata: Metadata = { title: "Ayarlar · Güvenlik" };
export const dynamic = "force-dynamic";

export default async function Page() {
  return <SecuritySettings isDefault={(await getSettings()).passwordIsDefault} />;
}

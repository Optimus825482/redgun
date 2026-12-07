import { redirect } from "next/navigation";
import { isAuthenticated } from "@/lib/security/session";
import { getSettings } from "@/lib/settings";
import { AppProvider } from "@/components/shell/app-context";
import { AppShell } from "@/components/shell/app-shell";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  if (!(await isAuthenticated())) redirect("/giris");
  const s = await getSettings();
  return (
    <AppProvider value={{ assistantName: s.assistantName, ttsEnabled: s.ttsEnabled, ttsVoice: s.ttsVoice, sttMode: s.sttMode }}>
      <AppShell passwordIsDefault={s.passwordIsDefault}>{children}</AppShell>
    </AppProvider>
  );
}

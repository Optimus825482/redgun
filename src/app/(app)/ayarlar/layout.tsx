import { SettingsTabs } from "@/components/settings/tabs";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
        <h1 className="text-xl font-semibold tracking-tight text-fg">Ayarlar</h1>
        <div className="mt-3"><SettingsTabs /></div>
        <div className="mt-5 space-y-4">{children}</div>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import { LogoMark } from "@/components/ui/logo";

export const metadata: Metadata = { title: "Bağlantı yok" };

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-bg px-6 text-center">
      <LogoMark className="size-12 text-fg" />
      <div className="flex size-14 items-center justify-center rounded-full border border-border bg-surface text-muted">
        <WifiOff className="size-6" aria-hidden />
      </div>
      <div className="space-y-2">
        <h1 className="text-xl font-semibold text-fg">Bağlantı yok</h1>
        <p className="max-w-sm text-sm text-muted">
          REDGUN sunucusuna ulaşılamıyor. İnternet bağlantınızı kontrol edin; bağlantı geri geldiğinde yeniden deneyin.
        </p>
      </div>
      {/* Düz bağlantı: çevrimdışıyken tam sayfa yenileme gerekir */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="inline-flex h-10 items-center rounded-md bg-accent px-5 text-sm font-medium text-accent-fg transition-colors hover:bg-accent-hover">
        Yeniden dene
      </a>
    </main>
  );
}

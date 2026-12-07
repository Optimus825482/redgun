"use client";
import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** beforeinstallprompt'u yakalar; tarayıcı yüklemeye uygunsa `install` döner. */
export function useInstallPrompt() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
    };
    const onInstalled = () => setEvt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  const install = useCallback(async () => {
    if (!evt) return;
    await evt.prompt();
    await evt.userChoice.catch(() => null);
    setEvt(null);
  }, [evt]);
  return { canInstall: evt !== null, install };
}

export function InstallButton() {
  const { canInstall, install } = useInstallPrompt();
  if (!canInstall) return null;
  return (
    <button
      type="button"
      onClick={install}
      className="flex h-10 w-full items-center gap-3 rounded-md px-2.5 text-[13px] font-medium text-muted transition-colors duration-150 hover:bg-surface-2/70 hover:text-fg"
    >
      <Download className="size-4" /> Uygulamayı yükle
    </button>
  );
}

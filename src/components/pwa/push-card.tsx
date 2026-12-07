"use client";
import { useEffect, useState } from "react";
import { BellRing, BellOff, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { disablePush, enablePush, getPushState, sendTestPush, type PushState } from "./push";

const TEXT: Record<PushState, string> = {
  on: "Bu cihaz kayıtlı. Uygulama kapalıyken de hatırlatıcılar bildirim olarak gelir.",
  off: "Bu cihazda kapalı. Açarsan uygulama kapalıyken de hatırlatıcı ve rutin görev alarmları bildirim olarak gelir.",
  denied: "Bildirim izni tarayıcıda engellenmiş. Adres çubuğundaki site ayarlarından izin verip sayfayı yenile.",
  "needs-install": "iPhone/iPad'de bildirim için önce Paylaş → Ana Ekrana Ekle ile uygulamayı yükleyip oradan aç.",
  unsupported: "Bu tarayıcı web bildirimlerini desteklemiyor.",
};

export function PushCard() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { getPushState().then(setState).catch(() => setState("unsupported")); }, []);
  if (!state) return null;

  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={state === "on" ? "text-accent" : "text-subtle"}>{state === "on" ? <BellRing className="size-5" /> : <BellOff className="size-5" />}</span>
        <div className="min-w-0">
          <p className="text-[14px] font-medium text-fg">Anlık bildirimler {state === "on" ? "açık" : "kapalı"}</p>
          <p className="text-[13px] text-muted">{TEXT[state]}</p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        {state === "off" && (
          <Button variant="primary" disabled={busy} onClick={() => run(async () => {
            const s = await enablePush(); setState(s);
            if (s === "on") toast.success("Bildirimler bu cihazda açıldı"); else if (s === "denied") toast.error("Bildirim izni verilmedi");
          })}><BellRing /> Bildirimleri aç</Button>
        )}
        {state === "on" && (
          <>
            <Button variant="outline" disabled={busy} onClick={() => run(async () => {
              if (await sendTestPush()) toast.success("Test bildirimi gönderildi"); else toast.error("Test bildirimi gönderilemedi");
            })}><Send /> Test</Button>
            <Button variant="ghost" disabled={busy} onClick={() => run(async () => { await disablePush(); setState(await getPushState()); toast("Bu cihazda bildirimler kapatıldı"); })}>Kapat</Button>
          </>
        )}
      </div>
    </div>
  );
}

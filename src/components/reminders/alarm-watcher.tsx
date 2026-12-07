"use client";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { ReminderItem } from "@/lib/ai/contracts";
import { notifyRemindersChanged, patchReminder } from "./utils";
import { syncPushSubscription } from "@/components/pwa/push";

let ctx: AudioContext | null = null;
function beep() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx ??= new AC();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    if (ctx.state !== "running") return; // etkileşim yoksa sessizce atla
    for (let i = 0; i < 3; i++) {
      const t = ctx.currentTime + i * 0.35;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine"; o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(t); o.stop(t + 0.28);
    }
  } catch {}
}

async function systemNotify(r: ReminderItem) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const body = r.note ? `${r.title} — ${r.note}` : r.title;
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) await reg.showNotification("Hatırlatıcı", { body, tag: `reminder-${r.id}` });
    else new Notification("Hatırlatıcı", { body, tag: `reminder-${r.id}` });
  } catch {}
}

export function AlarmWatcher() {
  const seen = useRef(new Set<number>());

  useEffect(() => {
    let stopped = false;
    const unlock = () => { beep0(); };
    function beep0() {
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ctx ??= new AC();
        ctx.resume().catch(() => {});
      } catch {}
    }
    window.addEventListener("pointerdown", unlock, { once: true });
    syncPushSubscription(); // izin daha önce verildiyse bu cihazın push aboneliğini tazele

    function show(r: ReminderItem) {
      if (seen.current.has(r.id)) return;
      seen.current.add(r.id);
      beep();
      navigator.vibrate?.([200, 100, 200, 100, 200]);
      systemNotify(r);
      toast(`⏰ ${r.title}`, {
        description: r.note ?? undefined,
        duration: Infinity,
        id: `reminder-${r.id}`,
        action: { label: "Tamam", onClick: () => { patchReminder(r.id, { status: "done" }).then(notifyRemindersChanged).catch(() => toast.error("Güncellenemedi")); } },
        cancel: {
          label: "10 dk ertele",
          onClick: () => {
            patchReminder(r.id, { dueAt: new Date(Date.now() + 10 * 60000).toISOString(), status: "pending" })
              .then(() => { seen.current.delete(r.id); notifyRemindersChanged(); })
              .catch(() => toast.error("Ertelenemedi"));
          },
        },
      });
    }

    async function poll() {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/reminders/due", { cache: "no-store" });
        if (!res.ok) return;
        const list = (await res.json()) as ReminderItem[];
        if (list.length) { list.forEach(show); notifyRemindersChanged(); }
      } catch {}
    }
    poll();
    const iv = setInterval(poll, 30000);
    const vis = () => document.visibilityState === "visible" && poll();
    document.addEventListener("visibilitychange", vis);
    return () => { stopped = true; clearInterval(iv); document.removeEventListener("visibilitychange", vis); window.removeEventListener("pointerdown", unlock); };
  }, []);

  return null;
}

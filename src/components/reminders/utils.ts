import { syncPushSubscription } from "@/components/pwa/push";
import type { ReminderItem } from "@/lib/ai/contracts";

export const TZ = "Europe/Istanbul";

/** "2026-12-07T14:30" (İstanbul yerel) → ISO (UTC+3 sabit) */
export function istanbulLocalToIso(local: string) {
  return new Date(`${local}:00+03:00`).toISOString();
}

export function formatDue(iso: string) {
  return new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function relativeTime(iso: string, now = Date.now()) {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const m = Math.round(abs / 60000);
  let t: string;
  if (m < 1) return diff >= 0 ? "birazdan" : "şimdi";
  if (m < 60) t = `${m} dakika`;
  else if (m < 1440) t = `${Math.round(m / 60)} saat`;
  else t = `${Math.round(m / 1440)} gün`;
  return diff >= 0 ? `${t} sonra` : `${t} önce`;
}

export async function patchReminder(id: number, body: Record<string, unknown>) {
  const res = await fetch(`/api/reminders/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error("İşlem başarısız");
  return (await res.json()) as ReminderItem;
}

export const REMINDERS_CHANGED = "redgun:reminders-changed";
export const notifyRemindersChanged = () => window.dispatchEvent(new Event(REMINDERS_CHANGED));

export async function requestNotificationPermission() {
  if (typeof Notification === "undefined" || Notification.permission !== "default") return;
  try { await Notification.requestPermission(); } catch {}
  if ((Notification.permission as NotificationPermission) === "granted") await syncPushSubscription();
}

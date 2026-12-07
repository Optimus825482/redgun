"use client";
// Web push aboneliği: izin verildiyse bu cihazı sunucuya kaydeder → uygulama kapalıyken de bildirim gelir.

export type PushState = "unsupported" | "needs-install" | "denied" | "off" | "on";

const supported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && typeof Notification !== "undefined";

function isIosBrowserTab() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
  return ios && !standalone;
}

function b64ToUint8(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration()) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

export async function getPushState(): Promise<PushState> {
  if (!supported()) return isIosBrowserTabSafe() ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}
function isIosBrowserTabSafe() { try { return isIosBrowserTab(); } catch { return false; } }

/** İzin yoksa ister (yalnız kullanıcı etkileşimiyle çağır), aboneliği oluşturup sunucuya kaydeder. */
export async function enablePush(): Promise<PushState> {
  if (!supported()) return isIosBrowserTabSafe() ? "needs-install" : "unsupported";
  if (Notification.permission === "default") await Notification.requestPermission().catch(() => {});
  if (Notification.permission !== "granted") return Notification.permission === "denied" ? "denied" : "off";
  await syncPushSubscription();
  return getPushState();
}

/** İzin zaten verilmişse aboneliği sessizce oluşturur/yeniler (açılışta çağrılır). */
export async function syncPushSubscription() {
  if (!supported() || Notification.permission !== "granted") return;
  try {
    const reg = await registration();
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const r = await fetch("/api/push/vapid", { cache: "no-store" });
      if (!r.ok) return;
      const { publicKey } = (await r.json()) as { publicKey: string };
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(publicKey) });
    }
    await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
  } catch (e) {
    console.warn("[push] abonelik kurulamadı", e);
  }
}

export async function disablePush() {
  const reg = await navigator.serviceWorker?.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await fetch("/api/push/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

export async function sendTestPush(): Promise<boolean> {
  const r = await fetch("/api/push/test", { method: "POST" });
  return r.ok;
}

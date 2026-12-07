// REDGUN service worker — bağımlılıksız. Sürümü değiştirmek eski önbellekleri temizler.
const VERSION = "v2";
const STATIC = `redgun-static-${VERSION}`;
const PAGES = `redgun-pages-${VERSION}`;
const PRECACHE = ["/offline", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(PAGES).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== STATIC && k !== PAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // API asla önbelleğe alınmaz

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(async () => (await caches.match("/offline")) || Response.error()),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
  }
});

// ───────── Web push: uygulama kapalıyken de hatırlatıcı bildirimi ─────────
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data && event.data.text() }; }
  const isReminder = typeof d.reminderId === "number";
  event.waitUntil(
    self.registration.showNotification(d.title || "REDGUN", {
      body: d.body || "",
      tag: d.tag || undefined,
      renotify: true,
      requireInteraction: isReminder,
      icon: "/icons/icon-192.png",
      badge: "/icons/favicon-32.png",
      vibrate: [200, 100, 200, 100, 200],
      data: { url: d.url || "/", reminderId: d.reminderId },
      actions: isReminder ? [{ action: "done", title: "Tamam" }, { action: "snooze", title: "10 dk ertele" }] : [],
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  const n = event.notification;
  const { url, reminderId } = n.data || {};
  n.close();
  const patch = (body) =>
    fetch(`/api/reminders/${reminderId}`, {
      method: "PATCH", credentials: "same-origin",
      headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => {});
  if (reminderId && event.action === "done") { event.waitUntil(patch({ status: "done" })); return; }
  if (reminderId && event.action === "snooze") {
    event.waitUntil(patch({ status: "pending", dueAt: new Date(Date.now() + 10 * 60000).toISOString() }));
    return;
  }
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const hit = all.find((c) => new URL(c.url).origin === self.location.origin);
    if (hit) { await hit.focus(); if (url) hit.navigate(url).catch(() => {}); return; }
    await self.clients.openWindow(url || "/");
  })());
});

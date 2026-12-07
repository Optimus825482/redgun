import "server-only";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { encrypt, decrypt } from "@/lib/security/crypto";

// VAPID anahtarları ilk kullanımda üretilip app_settings'e yazılır (özel anahtar şifreli).
let cached: { publicKey: string; privateKey: string } | null = null;

export async function getVapid(): Promise<{ publicKey: string; privateKey: string }> {
  if (cached) return cached;
  const [s] = await db.select({ pub: schema.appSettings.vapidPublic, priv: schema.appSettings.vapidPrivateEnc })
    .from(schema.appSettings).where(eq(schema.appSettings.id, 1));
  if (s?.pub && s.priv) return (cached = { publicKey: s.pub, privateKey: decrypt(s.priv) });
  const k = generateVAPIDKeys();
  // Eşzamanlı üretimde ilk yazan kazanır
  await db.update(schema.appSettings)
    .set({ vapidPublic: k.publicKey, vapidPrivateEnc: encrypt(k.privateKey) })
    .where(sql`${schema.appSettings.id} = 1 AND ${schema.appSettings.vapidPublic} IS NULL`);
  cached = null;
  return getVapid();
}

export type PushPayload = { title: string; body: string; tag?: string; url?: string; reminderId?: number };

/** Tüm kayıtlı cihazlara bildirim gönderir; süresi dolmuş abonelikleri (404/410) siler. Başarılı gönderim sayısını döner. */
export async function sendPushToAll(payload: PushPayload): Promise<number> {
  const subs = await db.select().from(schema.pushSubscriptions);
  if (!subs.length) return 0;
  const { publicKey, privateKey } = await getVapid();
  const subject = process.env.APP_DOMAIN ? `https://${process.env.APP_DOMAIN}` : "mailto:redgun@localhost";
  const body = JSON.stringify(payload);
  let ok = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body,
        { vapidDetails: { subject, publicKey, privateKey }, TTL: 60 * 60, urgency: "high" },
      );
      ok++;
      await db.update(schema.pushSubscriptions).set({ failures: 0, lastSuccessAt: new Date() }).where(eq(schema.pushSubscriptions.id, s.id));
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410 || s.failures >= 9) {
        await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, s.id));
      } else {
        await db.update(schema.pushSubscriptions).set({ failures: s.failures + 1 }).where(eq(schema.pushSubscriptions.id, s.id));
        console.error("[push]", code, e instanceof Error ? e.message : e);
      }
    }
  }));
  return ok;
}

export async function saveSubscription(sub: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent?: string | null) {
  await db.insert(schema.pushSubscriptions)
    .values({ endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent ?? null })
    .onConflictDoUpdate({ target: schema.pushSubscriptions.endpoint, set: { p256dh: sub.keys.p256dh, auth: sub.keys.auth, failures: 0 } });
}

export async function removeSubscription(endpoint: string) {
  await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.endpoint, endpoint));
}

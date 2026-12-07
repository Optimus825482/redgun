import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { getSettings } from "@/lib/settings";
import { createSession, verifyPassword } from "@/lib/security/session";

const FREE_ATTEMPTS = 5;
const BASE_LOCK_MS = 60_000; // 5 hatadan sonra 1 dk, sonra her hatada katlanarak
const MAX_LOCK_MS = 24 * 60 * 60_000;

function clientIp(req: Request) {
  const xff = req.headers.get("x-forwarded-for");
  return (xff?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown").slice(0, 64);
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const body = (await req.json().catch(() => null)) as { password?: unknown } | null;
  const password = typeof body?.password === "string" ? body.password : "";

  const [attempt] = await db.select().from(schema.loginAttempts).where(eq(schema.loginAttempts.ip, ip));
  const now = Date.now();
  if (attempt?.lockedUntil && attempt.lockedUntil.getTime() > now) {
    const retryAfter = Math.ceil((attempt.lockedUntil.getTime() - now) / 1000);
    return Response.json(
      { error: `Çok fazla hatalı deneme. ${retryAfter} saniye sonra tekrar dene.`, retryAfter },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  const settings = await getSettings();
  const ok = password.length > 0 && password.length <= 256 && (await verifyPassword(settings.passwordHash, password).catch(() => false));

  if (ok) {
    await db.delete(schema.loginAttempts).where(eq(schema.loginAttempts.ip, ip));
    await createSession(settings.sessionVersion);
    return Response.json({ ok: true });
  }

  const failures = (attempt?.failures ?? 0) + 1;
  const lockMs = failures >= FREE_ATTEMPTS ? Math.min(BASE_LOCK_MS * 2 ** (failures - FREE_ATTEMPTS), MAX_LOCK_MS) : 0;
  const lockedUntil = lockMs ? new Date(now + lockMs) : null;
  await db
    .insert(schema.loginAttempts)
    .values({ ip, failures, lockedUntil, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.loginAttempts.ip,
      set: { failures, lockedUntil, updatedAt: sql`now()` },
    });

  if (lockMs) {
    const retryAfter = Math.ceil(lockMs / 1000);
    return Response.json(
      { error: `Şifre hatalı. Güvenlik için ${retryAfter} saniye beklemen gerekiyor.`, retryAfter },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }
  const left = FREE_ATTEMPTS - failures;
  return Response.json(
    { error: left > 0 ? `Şifre hatalı. Kalan deneme: ${left}.` : "Şifre hatalı." },
    { status: 401 },
  );
}

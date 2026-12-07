import "server-only";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { hash, verify } from "@node-rs/argon2";
import { db, schema } from "@/lib/db/client";
import { eq } from "drizzle-orm";

export const SESSION_COOKIE = "redgun_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 gün
const secret = () => new TextEncoder().encode(process.env.APP_SECRET!);

export async function hashPassword(p: string) { return hash(p); }
export async function verifyPassword(h: string, p: string) { return verify(h, p); }

export async function createSession(sessionVersion: number) {
  const token = await new SignJWT({ sv: sessionVersion })
    .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${MAX_AGE}s`).sign(secret());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MAX_AGE,
  });
}
export async function destroySession() { (await cookies()).delete(SESSION_COOKIE); }

/** Yalnızca imza kontrolü (proxy.ts için, DB'siz). */
export async function verifyToken(token?: string) {
  if (!token) return null;
  try { return (await jwtVerify(token, secret())).payload as { sv: number }; } catch { return null; }
}

/** Tam doğrulama: imza + şifre değişince artan sessionVersion. Route handler / server component / action içinde kullan. */
export async function isAuthenticated(): Promise<boolean> {
  const p = await verifyToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!p) return false;
  const [s] = await db.select({ sv: schema.appSettings.sessionVersion }).from(schema.appSettings).where(eq(schema.appSettings.id, 1));
  return !!s && s.sv === p.sv;
}
/** API route'larında: yetkisizse 401 Response döndürür, yetkiliyse null. */
export async function requireAuth(): Promise<Response | null> {
  return (await isAuthenticated()) ? null : Response.json({ error: "Oturum gerekli" }, { status: 401 });
}

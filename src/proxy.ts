import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

// İyimser kontrol: imzasız/eksik oturum → /giris. Tam kontrol (sessionVersion) route'larda requireAuth() ile.
const PUBLIC = ["/giris", "/api/auth/login", "/manifest.webmanifest", "/sw.js", "/icons", "/favicon.ico", "/offline"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"))) return NextResponse.next();
  const token = req.cookies.get("redgun_session")?.value;
  let ok = false;
  if (token) {
    try { await jwtVerify(token, new TextEncoder().encode(process.env.APP_SECRET!)); ok = true; } catch {}
  }
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Oturum gerekli" }, { status: 401 });
  const url = req.nextUrl.clone(); url.pathname = "/giris"; url.search = "";
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|svg|jpg|ico|webp|woff2)$).*)"] };

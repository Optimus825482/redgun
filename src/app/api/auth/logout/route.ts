import { destroySession } from "@/lib/security/session";

export async function POST() {
  await destroySession();
  return Response.json({ ok: true });
}

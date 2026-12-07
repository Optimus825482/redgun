import { requireAuth } from "@/lib/security/session";
import { removeSubscription } from "@/lib/push";

export async function POST(req: Request) {
  const deny = await requireAuth();
  if (deny) return deny;
  const { endpoint } = (await req.json().catch(() => ({}))) as { endpoint?: string };
  if (endpoint) await removeSubscription(endpoint);
  return Response.json({ ok: true });
}

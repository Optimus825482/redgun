import { z } from "zod";
import { requireAuth } from "@/lib/security/session";
import { saveSubscription } from "@/lib/push";

const Sub = z.object({ endpoint: z.url(), keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }) });

export async function POST(req: Request) {
  const deny = await requireAuth();
  if (deny) return deny;
  const p = Sub.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Geçersiz abonelik" }, { status: 400 });
  await saveSubscription(p.data, req.headers.get("user-agent"));
  return Response.json({ ok: true });
}

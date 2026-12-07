import { z } from "zod";
import { requireAuth } from "@/lib/security/session";
import { updateReminder } from "@/lib/routines/service";

const patch = z.object({ status: z.enum(["done", "cancelled"]).optional(), dueAt: z.iso.datetime({ offset: true }).optional() });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const deny = await requireAuth();
  if (deny) return deny;
  const id = Number((await params).id);
  const p = patch.safeParse(await req.json().catch(() => null));
  if (!Number.isInteger(id) || !p.success) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
  const dueAt = p.data.dueAt ? new Date(p.data.dueAt) : undefined;
  if (dueAt && dueAt.getTime() < Date.now() - 60_000) return Response.json({ error: "Hatırlatma zamanı geçmişte olamaz" }, { status: 400 });
  const r = await updateReminder(id, { status: p.data.status, dueAt });
  return r ? Response.json(r) : Response.json({ error: "Hatırlatıcı bulunamadı" }, { status: 404 });
}

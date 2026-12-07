import { requireAuth } from "@/lib/security/session";
import { deleteRoutine, updateRoutine } from "@/lib/routines/service";
import { routinePatchSchema } from "@/lib/routines/validation";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const deny = await requireAuth();
  if (deny) return deny;
  const id = Number((await params).id);
  const p = routinePatchSchema.safeParse(await req.json().catch(() => null));
  if (!Number.isInteger(id) || !p.success) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
  const r = await updateRoutine(id, p.data);
  return r ? Response.json(r) : Response.json({ error: "Görev bulunamadı" }, { status: 404 });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const deny = await requireAuth();
  if (deny) return deny;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
  return (await deleteRoutine(id)) ? Response.json({ ok: true }) : Response.json({ error: "Görev bulunamadı" }, { status: 404 });
}

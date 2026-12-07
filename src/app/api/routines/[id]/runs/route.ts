import { z } from "zod";
import { requireAuth } from "@/lib/security/session";
import { setRoutineRun } from "@/lib/routines/service";

const body = z.object({
  forDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(["done", "skipped", "undo"]),
  note: z.string().max(1000).nullish(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const deny = await requireAuth();
  if (deny) return deny;
  const id = Number((await params).id);
  const p = body.safeParse(await req.json().catch(() => null));
  if (!Number.isInteger(id) || !p.success) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
  const r = await setRoutineRun(id, p.data.status, p.data.forDate, p.data.note);
  return r ? Response.json(r) : Response.json({ error: "Görev bulunamadı" }, { status: 404 });
}

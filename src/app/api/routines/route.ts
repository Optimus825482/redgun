import { requireAuth } from "@/lib/security/session";
import { createRoutine, listRoutines } from "@/lib/routines/service";
import { routineCreateSchema } from "@/lib/routines/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  const deny = await requireAuth();
  if (deny) return deny;
  return Response.json(await listRoutines());
}

export async function POST(req: Request) {
  const deny = await requireAuth();
  if (deny) return deny;
  const p = routineCreateSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Geçersiz istek: başlık ve zamanlama gerekli" }, { status: 400 });
  return Response.json(await createRoutine(p.data));
}

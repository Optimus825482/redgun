import { z } from "zod";
import { requireAuth } from "@/lib/security/session";
import { confirmIncident } from "@/lib/memory/extract";

const schema = z.object({
  title: z.string().min(1).optional(),
  symptom: z.string().min(1).optional(),
  module: z.string().nullable().optional(),
  errorCode: z.string().nullable().optional(),
  tables: z.array(z.string()).optional(),
  rootCause: z.string().nullable().optional(),
  resolution: z.string().nullable().optional(),
  outcome: z.enum(["solved", "partial", "unsolved"]).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const deny = await requireAuth();
  if (deny) return deny;
  const id = Number((await params).id);
  const p = schema.safeParse((await req.json().catch(() => ({}))) ?? {});
  if (!Number.isInteger(id) || !p.success) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
  const r = await confirmIncident(id, p.data);
  if (!r) return Response.json({ error: "Arıza kaydı bulunamadı" }, { status: 404 });
  return Response.json({ ...r, status: "confirmed" });
}

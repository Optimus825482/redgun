import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireAuth } from "@/lib/security/session";
import { db, schema } from "@/lib/db/client";
import { enqueueEmbedding } from "@/lib/embed";
import { toDraft } from "@/lib/memory/extract";

const patchSchema = z.object({
  title: z.string().min(1).optional(),
  symptom: z.string().min(1).optional(),
  module: z.string().nullable().optional(),
  errorCode: z.string().nullable().optional(),
  tables: z.array(z.string()).optional(),
  rootCause: z.string().nullable().optional(),
  resolution: z.string().nullable().optional(),
  outcome: z.enum(["solved", "partial", "unsolved"]).optional(),
  invalidated: z.boolean().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const deny = await requireAuth();
  if (deny) return deny;
  const id = Number((await params).id);
  const p = patchSchema.safeParse(await req.json().catch(() => null));
  if (!Number.isInteger(id) || !p.success) return Response.json({ error: "Geçersiz istek" }, { status: 400 });
  const [row] = await db.update(schema.incidents).set({ ...p.data, updatedAt: new Date() }).where(eq(schema.incidents.id, id)).returning();
  if (!row) return Response.json({ error: "Arıza kaydı bulunamadı" }, { status: 404 });
  if (row.status === "confirmed" && !row.invalidated) await enqueueEmbedding("incident", id);
  return Response.json({ ...toDraft(row), status: row.status, occurredAt: row.occurredAt.toISOString(), invalidated: row.invalidated });
}

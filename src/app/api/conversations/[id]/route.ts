import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { requireAuth } from "@/lib/security/session";
import { db, schema } from "@/lib/db/client";
import { rowToUIMessage } from "@/lib/memory/write";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const deny = await requireAuth();
  if (deny) return deny;
  const { id } = await params;
  const [conversation] = await db.select().from(schema.conversations).where(eq(schema.conversations.id, id));
  if (!conversation) return Response.json({ error: "Sohbet bulunamadı" }, { status: 404 });
  const rows = await db.select().from(schema.messages).where(eq(schema.messages.conversationId, id)).orderBy(asc(schema.messages.seq));
  return Response.json({ conversation, messages: rows.map(rowToUIMessage) });
}

const patchSchema = z.object({ title: z.string().trim().min(1).max(120).optional(), pinned: z.boolean().optional(), archived: z.boolean().optional() });

// DELETE yok: hafıza kalıcıdır.
export async function PATCH(req: Request, { params }: Ctx) {
  const deny = await requireAuth();
  if (deny) return deny;
  const { id } = await params;
  const p = patchSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Geçersiz alanlar" }, { status: 400 });
  const { archived, ...rest } = p.data;
  const set: Partial<typeof schema.conversations.$inferInsert> = { ...rest };
  if (archived !== undefined) {
    set.archivedAt = archived ? new Date() : null;
    if (archived) set.pinned = false; // arşivlenen sohbet sabit kalmaz
  }
  if (!Object.keys(set).length) return Response.json({ error: "Güncellenecek alan yok" }, { status: 400 });
  const [row] = await db.update(schema.conversations).set(set).where(eq(schema.conversations.id, id)).returning();
  if (!row) return Response.json({ error: "Sohbet bulunamadı" }, { status: 404 });
  return Response.json(row);
}

import { desc, isNotNull, isNull } from "drizzle-orm";
import { requireAuth } from "@/lib/security/session";
import { db, schema } from "@/lib/db/client";
import type { ConversationListItem } from "@/lib/ai/contracts";

export async function GET(req: Request) {
  const deny = await requireAuth();
  if (deny) return deny;
  const archived = new URL(req.url).searchParams.get("arsiv") === "1";
  const c = schema.conversations;
  const rows = await db.select({ id: c.id, title: c.title, updatedAt: c.updatedAt, pinned: c.pinned, archivedAt: c.archivedAt })
    .from(c)
    .where(archived ? isNotNull(c.archivedAt) : isNull(c.archivedAt))
    .orderBy(...(archived ? [desc(c.archivedAt)] : [desc(c.pinned), desc(c.updatedAt)]))
    .limit(500);
  const out: ConversationListItem[] = rows.map(({ archivedAt, ...r }) => ({ ...r, updatedAt: r.updatedAt.toISOString(), archived: !!archivedAt }));
  return Response.json(out);
}

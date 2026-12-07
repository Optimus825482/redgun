import { desc } from "drizzle-orm";
import { requireAuth } from "@/lib/security/session";
import { db, schema } from "@/lib/db/client";
import type { ConversationListItem } from "@/lib/ai/contracts";

export async function GET() {
  const deny = await requireAuth();
  if (deny) return deny;
  const rows = await db.select({ id: schema.conversations.id, title: schema.conversations.title, updatedAt: schema.conversations.updatedAt, pinned: schema.conversations.pinned })
    .from(schema.conversations).orderBy(desc(schema.conversations.pinned), desc(schema.conversations.updatedAt)).limit(500);
  const out: ConversationListItem[] = rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() }));
  return Response.json(out);
}

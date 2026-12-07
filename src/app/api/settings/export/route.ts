import { requireAuth } from "@/lib/security/session";
import { db, schema } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const deny = await requireAuth();
  if (deny) return deny;
  const [conversations, messages, incidents, facts, procedures] = await Promise.all([
    db.select().from(schema.conversations),
    db.select({ id: schema.messages.id, conversationId: schema.messages.conversationId, seq: schema.messages.seq, role: schema.messages.role, text: schema.messages.text, sources: schema.messages.sources, createdAt: schema.messages.createdAt }).from(schema.messages),
    db.select().from(schema.incidents),
    db.select().from(schema.facts),
    db.select().from(schema.procedures),
  ]);
  const strip = <T extends { tsv?: unknown }>(rows: T[]) => rows.map(({ tsv: _t, ...r }) => r);
  const body = JSON.stringify({ exportedAt: new Date().toISOString(), conversations, messages, incidents: strip(incidents), facts: strip(facts), procedures: strip(procedures) }, null, 2);
  return new Response(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="redgun-hafiza-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}

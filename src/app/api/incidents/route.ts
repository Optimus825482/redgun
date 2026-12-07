import { desc, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/security/session";
import { db, schema } from "@/lib/db/client";
import { toDraft } from "@/lib/memory/extract";
import { toOrTsQuery } from "@/lib/memory/score";
import type { IncidentListItem } from "@/lib/ai/contracts";

export async function GET(req: Request) {
  const deny = await requireAuth();
  if (deny) return deny;
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  const tsq = q ? toOrTsQuery(q) : null;
  const i = schema.incidents;
  const base = db.select().from(i);
  const codeMatch = sql`(${i.errorCode} IS NOT NULL AND length(${i.errorCode}) >= 2 AND strpos(lower(${q}), lower(${i.errorCode})) > 0)`;
  const rows = !q
    ? await base.orderBy(desc(i.occurredAt)).limit(200)
    : tsq
      ? await base.where(sql`${i.tsv} @@ to_tsquery('turkish', ${tsq}) OR ${codeMatch}`)
          .orderBy(sql`ts_rank(${i.tsv}, to_tsquery('turkish', ${tsq})) DESC`, desc(i.occurredAt)).limit(100)
      : await base.where(codeMatch).orderBy(desc(i.occurredAt)).limit(100);
  const out: IncidentListItem[] = rows.map((r) => ({
    ...toDraft(r), status: r.status as IncidentListItem["status"], occurredAt: r.occurredAt.toISOString(),
    invalidated: r.invalidated,
  } as IncidentListItem));
  return Response.json(out);
}

import type { Metadata } from "next";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { pendingEmbeddingJobs } from "@/lib/embed/worker";
import { MemorySettings } from "@/components/settings/memory-settings";

export const metadata: Metadata = { title: "Ayarlar · Hafıza" };
export const dynamic = "force-dynamic";

import type { PgTable } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
const count = (t: PgTable, where?: SQL) =>
  db.select({ n: sql<number>`count(*)::int` }).from(t).where(where).then((r) => r[0]?.n ?? 0);

export default async function Page() {
  const s = schema;
  const [messages, conversations, confirmed, drafts, facts, procedures, embeddings, pending] = await Promise.all([
    count(s.messages), count(s.conversations),
    count(s.incidents, eq(s.incidents.status, "confirmed")), count(s.incidents, eq(s.incidents.status, "draft")),
    count(s.facts), count(s.procedures), count(s.embeddings), pendingEmbeddingJobs(),
  ]);
  return <MemorySettings stats={{ messages, conversations, confirmed, drafts, facts, procedures, embeddings, pending }} />;
}

import "server-only";
import { eq, sql } from "drizzle-orm";
import { generateText, type UIMessage } from "ai";
import { db, schema } from "@/lib/db/client";
import { enqueueEmbedding } from "@/lib/embed";
import { getModelForRole } from "@/lib/ai/registry";
import { uiMessageText } from "@/lib/memory/score";

export const DEFAULT_TITLE = "Yeni sohbet";

export async function ensureConversation(id: string) {
  await db.insert(schema.conversations).values({ id }).onConflictDoNothing();
  const [c] = await db.select().from(schema.conversations).where(eq(schema.conversations.id, id));
  return c;
}

/** Mesajı L0 arşive yazar (aynı id tekrar gelirse günceller) ve embedding kuyruğuna ekler. */
export async function saveMessage(
  conversationId: string, msg: UIMessage, sources?: Array<{ type: string; ref: string; title?: string }>,
): Promise<{ seq: number; text: string }> {
  const text = uiMessageText(msg);
  const [existing] = await db.select({ seq: schema.messages.seq }).from(schema.messages).where(eq(schema.messages.id, msg.id));
  let seq: number;
  if (existing) {
    seq = existing.seq;
    await db.update(schema.messages).set({ parts: msg.parts, text, sources: sources ?? null }).where(eq(schema.messages.id, msg.id));
  } else {
    const [m] = await db.select({ n: sql<number>`coalesce(max(${schema.messages.seq}), 0)::int` })
      .from(schema.messages).where(eq(schema.messages.conversationId, conversationId));
    seq = (m?.n ?? 0) + 1;
    await db.insert(schema.messages).values({
      id: msg.id, conversationId, seq, role: msg.role, parts: msg.parts, text, sources: sources ?? null,
    });
  }
  await db.update(schema.conversations).set({ updatedAt: new Date(), archivedAt: null }).where(eq(schema.conversations.id, conversationId)); // yeni mesaj arşivden çıkarır
  if (text) await enqueueEmbedding("message", msg.id);
  return { seq, text };
}

/** Başlık hâlâ varsayılansa ilk kullanıcı mesajından kısa Türkçe başlık üretir. */
export async function autoTitle(conversationId: string, firstUserText: string): Promise<void> {
  const [c] = await db.select({ title: schema.conversations.title }).from(schema.conversations).where(eq(schema.conversations.id, conversationId));
  if (!c || c.title !== DEFAULT_TITLE || !firstUserText.trim()) return;
  let title = firstUserText.replace(/\s+/g, " ").trim().slice(0, 60);
  const fast = await getModelForRole("fast");
  if (fast) {
    try {
      const { text } = await generateText({
        model: fast.model,
        temperature: 0.2,
        instructions: "Kullanıcının mesajı için en fazla 6 kelimelik, Türkçe, tırnaksız ve noktalama işaretsiz bir sohbet başlığı yaz. Yalnızca başlığı döndür. Kişisel veri (ad, TCKN) içerme.",
        prompt: firstUserText.slice(0, 2000),
        maxOutputTokens: 30,
      });
      const t = text.replace(/["'\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
      if (t) title = t;
    } catch (e) {
      console.error("[autoTitle]", e instanceof Error ? e.message : e);
    }
  }
  await db.update(schema.conversations).set({ title }).where(eq(schema.conversations.id, conversationId));
}

/** DB satırı → UIMessage */
export function rowToUIMessage(r: typeof schema.messages.$inferSelect): UIMessage {
  return { id: r.id, role: r.role as UIMessage["role"], parts: r.parts as UIMessage["parts"] };
}

import "server-only";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { generateText } from "ai";
import { db, schema } from "@/lib/db/client";
import { enqueueEmbedding } from "@/lib/embed";
import { getModelForRole } from "@/lib/ai/registry";

const THRESHOLD = 24; // özetlenmemiş mesaj sayısı eşiği
const KEEP_RECENT = 8; // son N mesaj ham kalır (L1 çalışma penceresi)

/** 24+ özetlenmemiş mesaj varsa eskilerini hızlı modelle kayan özete katar. */
export async function maybeSummarize(conversationId: string): Promise<boolean> {
  const [c] = await db.select().from(schema.conversations).where(eq(schema.conversations.id, conversationId));
  if (!c) return false;
  const [cnt] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.messages)
    .where(and(eq(schema.messages.conversationId, conversationId), gt(schema.messages.seq, c.summarizedUpTo)));
  if ((cnt?.n ?? 0) < THRESHOLD) return false;

  const fast = await getModelForRole("fast");
  if (!fast) return false;

  const rows = await db.select({ seq: schema.messages.seq, role: schema.messages.role, text: schema.messages.text })
    .from(schema.messages)
    .where(and(eq(schema.messages.conversationId, conversationId), gt(schema.messages.seq, c.summarizedUpTo)))
    .orderBy(asc(schema.messages.seq));
  const old = rows.slice(0, rows.length - KEEP_RECENT);
  if (!old.length) return false;

  const transcript = old.map((m) => `${m.role === "user" ? "Tamer" : "Asistan"}: ${m.text.slice(0, 1500)}`).join("\n\n");
  try {
    const { text } = await generateText({
      model: fast.model,
      temperature: 0.2,
      instructions: "Bir Karmed HBYS destek sohbetinin kayan özetini Türkçe yaz. Önceki özeti yeni mesajlarla birleştir. Koru: arıza belirtileri, modül, hata kodları, tablo adları, denenen SQL'ler ve sonuçları, kök neden, çözüm, açık kalan sorular. Hasta kişisel verisi yazma. En fazla 300 kelime, madde işaretli.",
      prompt: `ÖNCEKİ ÖZET:\n${c.summary ?? "(yok)"}\n\nYENİ MESAJLAR:\n${transcript}`,
      maxOutputTokens: 800,
    });
    if (!text.trim()) return false;
    await db.update(schema.conversations)
      .set({ summary: text.trim(), summarizedUpTo: old[old.length - 1].seq })
      .where(eq(schema.conversations.id, conversationId));
    await enqueueEmbedding("conversation_summary", conversationId);
    return true;
  } catch (e) {
    console.error("[maybeSummarize]", e instanceof Error ? e.message : e);
    return false;
  }
}

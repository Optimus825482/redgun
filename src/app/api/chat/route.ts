import { after } from "next/server";
import { asc, and, eq, gt } from "drizzle-orm";
import {
  convertToModelMessages, createIdGenerator, createUIMessageStreamResponse, isStepCount, streamText, toUIMessageStream,
  wrapLanguageModel, type LanguageModel, type UIMessage,
} from "ai";
import { requireAuth } from "@/lib/security/session";
import { db, schema } from "@/lib/db/client";
import { getModelForRole, type ResolvedModel } from "@/lib/ai/registry";
import { getActiveSoul, getSettings } from "@/lib/settings";
import { buildInstructions } from "@/lib/ai/prompt";
import { buildTools } from "@/lib/ai/tools";
import { autoTitle, ensureConversation, rowToUIMessage, saveMessage } from "@/lib/memory/write";
import { maybeSummarize } from "@/lib/memory/summarize";
import { getTodayRoutines } from "@/lib/routines/service";
import { recall } from "@/lib/memory/recall";
import { extractSourceTags, uiMessageText } from "@/lib/memory/score";

export const maxDuration = 300;

const NO_MODEL = "Sohbet modeli atanmamış. Ayarlar → LLM Sağlayıcıları'ndan model ekleyip 'Ana sohbet' rolüne atayın.";
const isImage = (p: UIMessage["parts"][number]) => p.type === "file" && p.mediaType?.startsWith("image/");

type V4 = Exclude<LanguageModel, string>;
/** Birincil model akış başlatırken hata verirse bir kez fallback modelle dener. */
function withFallback(primary: ResolvedModel, fallback: ResolvedModel | null): LanguageModel {
  if (!fallback || fallback.row.id === primary.row.id) return primary.model;
  const fb = fallback.model as V4;
  return wrapLanguageModel({
    model: primary.model as Parameters<typeof wrapLanguageModel>[0]["model"],
    middleware: {
      wrapStream: async ({ doStream, params }) => {
        try { return await doStream(); } catch (e) {
          console.error("[chat] birincil model hatası, fallback deneniyor:", e instanceof Error ? e.message : e);
          return (fb as unknown as { doStream: (p: typeof params) => ReturnType<typeof doStream> }).doStream(params);
        }
      },
    },
  });
}

export async function POST(req: Request) {
  const deny = await requireAuth();
  if (deny) return deny;

  const body = (await req.json().catch(() => null)) as { id?: string; messages?: UIMessage[] } | null;
  const id = body?.id;
  const last = body?.messages?.at(-1);
  if (!id || typeof id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || !last || last.role !== "user") {
    return Response.json({ error: "Geçersiz istek: id ve son kullanıcı mesajı gerekli." }, { status: 400 });
  }

  const chat = await getModelForRole("chat");
  if (!chat) return Response.json({ error: NO_MODEL }, { status: 400 });

  const conv = await ensureConversation(id);
  const { seq, text: userText } = await saveMessage(id, last);

  // Geçmiş: özetlenmiş kısım özet olarak, sonrası ham mesajlar
  const rows = await db.select().from(schema.messages)
    .where(and(eq(schema.messages.conversationId, id), gt(schema.messages.seq, conv.summarizedUpTo)))
    .orderBy(asc(schema.messages.seq));
  let history = rows.map(rowToUIMessage);

  // Görsel varsa ve ana model görsel desteklemiyorsa 'vision' rolüne geç
  let primary = chat;
  const hasImage = history.some((m) => m.parts.some(isImage));
  if (hasImage && !chat.row.capabilities.vision) {
    const v = await getModelForRole("vision");
    if (v?.row.capabilities.vision) primary = v;
  }
  const hasVision = !!primary.row.capabilities.vision;
  if (hasImage && !hasVision) {
    history = history.map((m) => ({
      ...m,
      parts: m.parts.map((p) => (isImage(p) ? { type: "text" as const, text: "[Görsel eklendi ancak görsel destekli model atanmadı; içeriği okunamadı.]" } : p)),
    }));
  }

  const [settings, fallback] = await Promise.all([getSettings(), getModelForRole("fallback")]);
  const [soul, recalled, todayRoutines] = await Promise.all([
    getActiveSoul(settings.assistantName),
    recall(userText, { conversationId: id }).catch((e) => { console.error("[chat.recall]", e); return { hits: [], contextText: "" }; }),
    getTodayRoutines().catch(() => []),
  ]);

  const instructions = buildInstructions({
    settings, soul: soul.content, recallText: recalled.contextText, hasVision, conversationSummary: conv.summary, todayRoutines,
  });
  const tools = buildTools({ conversationId: id, settings });
  const modelMessages = await convertToModelMessages(history, { tools, ignoreIncompleteToolCalls: true });

  const result = streamText({
    model: withFallback(primary, fallback),
    instructions,
    messages: modelMessages,
    tools,
    temperature: 0.2,
    stopWhen: isStepCount(8),
    onError: ({ error }) => console.error("[chat.stream]", error instanceof Error ? error.message : error),
  });

  let resolveDone!: () => void;
  const done = new Promise<void>((r) => { resolveDone = r; });
  after(async () => {
    await done;
    if (seq === 1 || conv.title === "Yeni sohbet") await autoTitle(id, userText).catch(() => {});
    await maybeSummarize(id).catch((e) => console.error("[chat.summarize]", e));
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      tools,
      originalMessages: history,
      generateMessageId: createIdGenerator({ prefix: "msg", size: 16 }),
      onError: (e) => {
        const m = e instanceof Error ? e.message : String(e);
        return `Model yanıt veremedi: ${m.slice(0, 300)}`;
      },
      onEnd: async ({ responseMessage }) => {
        try {
          if (responseMessage?.role === "assistant" && responseMessage.parts.length) {
            await saveMessage(id, responseMessage, extractSourceTags(uiMessageText(responseMessage)));
          }
        } catch (e) {
          console.error("[chat.save]", e);
        } finally {
          resolveDone();
        }
      },
    }),
  });
}

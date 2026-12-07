"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type FileUIPart, type UIMessage } from "ai";
import { AlertTriangle, ArrowDown, Cpu, Database, Lock, Pill, RotateCcw, Settings, Radio } from "lucide-react";
import { LogoMark } from "@/components/ui/logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAppSettings, EVENTS, emit } from "@/components/shell/app-context";
import { Composer, type ComposerHandle } from "./composer";
import { ChatMessage, ThinkingIndicator, messageText } from "./message";
import { ChatActionsContext } from "./chat-context";
import { speak, stopSpeaking } from "./media";

export function newId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x: number) => x.toString(16).padStart(2, "0")).join("");
}

const EXAMPLES = [
  { icon: Radio, text: "C4 -7 hatası alıyorum" },
  { icon: Pill, text: "Eczanede stok çıkışı yapılamıyor" },
  { icon: Lock, text: "Sistem kilitlendi, kim kimi blokluyor?" },
  { icon: Database, text: "Hastanın yatış bilgisi hangi tabloda?" },
];

function isModelMissing(error: Error) {
  const e = error as Error & { statusCode?: number };
  return (e.statusCode === 400 || /"?status"?\s*:\s*400/.test(e.message)) && /model/i.test(e.message);
}
function errorMessage(error: Error) {
  try {
    const j = JSON.parse(error.message) as { error?: string };
    if (j.error) return j.error;
  } catch {}
  return error.message && error.message.length < 300 ? error.message : "Beklenmeyen bir hata oluştu.";
}

export function ChatView({ id, initialMessages, isNew }: { id: string; initialMessages: UIMessage[]; isNew?: boolean }) {
  const { assistantName, ttsEnabled, ttsVoice } = useAppSettings();
  const composer = useRef<ComposerHandle>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const started = useRef(!isNew);
  const [atBottom, setAtBottom] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const transport = useMemo(() => new DefaultChatTransport({ api: "/api/chat" }), []);
  const { messages, sendMessage, status, stop, error, regenerate, clearError } = useChat({
    id,
    messages: initialMessages,
    transport,
    onFinish: ({ message, isAbort, isError }) => {
      emit(EVENTS.conversationsChanged);
      if (ttsEnabled && !isAbort && !isError) {
        const t = messageText(message);
        if (t && speak(t, ttsVoice, () => setSpeakingId(null))) setSpeakingId(message.id);
      }
    },
  });

  const busy = status === "submitted" || status === "streaming";

  const send = useCallback(
    ({ text, files }: { text: string; files: FileUIPart[] }) => {
      if (!started.current) {
        started.current = true;
        window.history.replaceState(null, "", `/sohbet/${id}`);
        setTimeout(() => emit(EVENTS.conversationsChanged), 1500);
      }
      stick.current = true;
      if (error) clearError();
      sendMessage(files.length ? { text, files } : { text });
    },
    [id, sendMessage, error, clearError],
  );

  const actions = useMemo(
    () => ({
      openSqlPaste: (prefill?: string) => composer.current?.openSqlPaste(prefill),
      sendText: (text: string) => send({ text, files: [] }),
    }),
    [send],
  );

  // Alta yapışkan kaydırma
  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, status]);
  useEffect(() => () => stopSpeaking(), []);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stick.current = near;
    setAtBottom(near);
  }

  const onSpeak = useCallback(
    (mid: string) => {
      if (speakingId === mid) { stopSpeaking(); setSpeakingId(null); return; }
      const m = messages.find((x) => x.id === mid);
      if (m && speak(messageText(m), ttsVoice, () => setSpeakingId(null))) setSpeakingId(mid);
    },
    [messages, speakingId, ttsVoice],
  );

  const last = messages[messages.length - 1];
  const lastHasContent = last?.role === "assistant" && last.parts.some((p) => (p.type === "text" && p.text.trim()) || p.type.startsWith("tool-") || p.type === "dynamic-tool");
  const thinking = status === "submitted" || (status === "streaming" && !lastHasContent);
  const empty = messages.length === 0;

  return (
    <ChatActionsContext.Provider value={actions}>
      <div className="flex h-full flex-col">
        <div ref={scroller} onScroll={onScroll} className="relative min-h-0 flex-1 overflow-y-auto">
          {empty && !error ? (
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center px-4 py-10 md:px-6">
              <LogoMark className="size-11 text-fg" />
              <h1 className="mt-6 text-2xl font-semibold tracking-tight text-fg md:text-[28px]">Merhaba Tamer, ben {assistantName}.</h1>
              <p className="mt-2 max-w-xl text-[15px] leading-7 text-muted">
                Karmed HBYS, Oracle ve hastane sistemleriyle ilgili ne yaşıyorsan anlat — hata mesajı, ekran görüntüsü ya da SQL sonucu
                olabilir. Birlikte adım adım çözelim.
              </p>
              <div className="mt-8 grid gap-2 sm:grid-cols-2">
                {EXAMPLES.map(({ icon: Icon, text }) => (
                  <button
                    key={text}
                    type="button"
                    onClick={() => send({ text, files: [] })}
                    className="group flex min-h-14 items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-left text-[14px] text-fg shadow-xs transition-colors duration-150 hover:border-border-strong hover:bg-surface-2"
                  >
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-surface-2 text-muted transition-colors duration-150 group-hover:bg-accent-soft group-hover:text-accent-text">
                      <Icon className="size-4" />
                    </span>
                    {text}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8 md:px-6">
              {messages.map((m) => (
                <ChatMessage
                  key={m.id}
                  message={m}
                  name={assistantName}
                  speaking={speakingId === m.id}
                  onSpeak={onSpeak}
                  streaming={busy && m.id === last?.id}
                />
              ))}
              {thinking && <ThinkingIndicator name={assistantName} />}
              {error && (isModelMissing(error) ? <ModelMissing /> : (
                <div role="alert" className="flex flex-col gap-3 rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 sm:flex-row sm:items-center">
                  <AlertTriangle className="size-4 shrink-0 text-danger" />
                  <p className="flex-1 text-[13px] text-fg">{errorMessage(error)}</p>
                  <Button size="sm" variant="secondary" onClick={() => regenerate()}>
                    <RotateCcw /> Yeniden dene
                  </Button>
                </div>
              ))}
            </div>
          )}
          {!atBottom && !empty && (
            <button
              type="button"
              onClick={() => { const el = scroller.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); }}
              className="sticky bottom-3 mx-auto flex size-9 items-center justify-center rounded-full border border-border bg-elevated text-muted shadow-md hover:text-fg"
              aria-label="En alta in"
            >
              <ArrowDown className="size-4" />
            </button>
          )}
        </div>
        <Composer ref={composer} conversationId={id} busy={busy} onSend={send} onStop={stop} />
      </div>
    </ChatActionsContext.Provider>
  );
}

function ModelMissing() {
  return (
    <div className="flex flex-col items-center rounded-xl border border-border bg-surface px-6 py-10 text-center shadow-xs">
      <span className="inline-flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent-text">
        <Cpu className="size-5" />
      </span>
      <h2 className="mt-4 text-base font-semibold text-fg">Henüz bir sohbet modeli atanmamış</h2>
      <p className="mt-2 max-w-md text-[13px] leading-6 text-muted">
        Yanıt verebilmem için Ayarlar’dan bir LLM sağlayıcısı ekleyip “Ana sohbet modeli” rolüne bir model ataman gerekiyor.
      </p>
      <Link href="/ayarlar" className={buttonVariants({ variant: "primary", className: "mt-6" })}>
        <Settings /> Ayarlar’a git
      </Link>
    </div>
  );
}

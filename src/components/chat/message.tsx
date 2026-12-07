"use client";
import { memo, useState } from "react";
import type { UIMessage } from "ai";
import { ChevronRight, FileText, Lightbulb, Table2, Volume2, VolumeX } from "lucide-react";
import { LogoMark } from "@/components/ui/logo";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/components/ui/cn";
import { CodeBlock, Markdown } from "./markdown";
import { ToolPart, type AnyToolPart } from "./tool-part";

export function messageText(m: UIMessage) {
  return m.parts.map((p) => (p.type === "text" ? p.text : "")).join("\n\n").trim();
}

/** Kullanıcı metnini gövde / SQL sonucu / ekli belgeler olarak ayırır. */
function splitUserText(text: string) {
  const idx = text.search(/(^|\n\n)Ekli belge: /);
  const head = idx >= 0 ? text.slice(0, idx) : text;
  const docs = idx >= 0
    ? text.slice(idx).split(/(?:^|\n\n)Ekli belge: /).filter(Boolean).map((chunk) => {
        const nl = chunk.indexOf("\n");
        return { name: nl >= 0 ? chunk.slice(0, nl) : chunk, body: nl >= 0 ? chunk.slice(nl + 1) : "" };
      })
    : [];
  const sql = head.startsWith("Aşağıdaki SQL sonucunu analiz et:\n");
  return { body: sql ? head.slice("Aşağıdaki SQL sonucunu analiz et:\n".length) : head, sql, docs };
}

/** Kullanıcı metnindeki ```dil ... ``` bloklarını kod kutusu olarak gösterir. */
function UserBody({ text }: { text: string }) {
  const parts = text.split(/```([\w+-]*)\n?([\s\S]*?)(?:```|$)/g);
  const out = [];
  for (let i = 0; i < parts.length; i += 3) {
    if (parts[i].trim()) out.push(<div key={i} className="whitespace-pre-wrap break-words">{parts[i].trim()}</div>);
    if (i + 2 < parts.length) out.push(<CodeBlock key={i + 1} lang={parts[i + 1]} code={parts[i + 2].replace(/\n$/, "")} />);
  }
  return <>{out}</>;
}

function UserMessage({ message }: { message: UIMessage }) {
  const { body, sql, docs } = splitUserText(messageText(message));
  const images = message.parts.filter((p) => p.type === "file" && p.mediaType?.startsWith("image/")) as Array<{ url: string; filename?: string }>;
  return (
    <div className="flex justify-end animate-fade-in">
      <div className="flex max-w-[88%] flex-col items-end gap-2 md:max-w-[75%]">
        {images.length > 0 && (
          <div className="flex flex-wrap justify-end gap-2">
            {images.map((img, i) => (
              <a key={i} href={img.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={img.filename ?? "görsel"} className="max-h-48 max-w-[240px] object-cover" />
              </a>
            ))}
          </div>
        )}
        {body.trim() && (
          <div className={cn("min-w-0 rounded-xl rounded-br-sm border border-border bg-surface-2 px-4 py-2.5 text-[15px] leading-6 text-fg", (sql || body.includes("```")) && "w-full")}>
            {sql && (
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-accent-text">
                <Table2 className="size-3" /> SQL sonucu
              </div>
            )}
            {sql ? (
              <div className="max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-[12px] leading-5">{body.trim()}</div>
            ) : (
              <UserBody text={body.trim()} />
            )}
          </div>
        )}
        {docs.map((d, i) => (
          <details key={i} className="group w-full max-w-sm rounded-lg border border-border bg-surface text-xs">
            <summary className="flex h-9 cursor-pointer list-none items-center gap-2 px-3 text-fg">
              <FileText className="size-3.5 text-accent-text" />
              <span className="truncate">{d.name}</span>
              <ChevronRight className="ml-auto size-3.5 text-subtle transition-transform group-open:rotate-90" />
            </summary>
            <pre className="max-h-56 overflow-auto whitespace-pre-wrap border-t border-border p-3 font-mono text-[11px] leading-5 text-muted">{d.body}</pre>
          </details>
        ))}
      </div>
    </div>
  );
}

function Reasoning({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (!text.trim()) return null;
  return (
    <div className="my-1">
      <button type="button" onClick={() => setOpen((o) => !o)} className="inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-xs text-subtle hover:text-muted">
        <Lightbulb className="size-3.5" /> Düşünce süreci
        <ChevronRight className={cn("size-3 transition-transform", open && "rotate-90")} />
      </button>
      {open && <p className="ml-2 whitespace-pre-wrap border-l border-border pl-3 text-xs leading-5 text-subtle">{text}</p>}
    </div>
  );
}

function AssistantMessage({
  message,
  name,
  speaking,
  onSpeak,
  streaming,
}: {
  message: UIMessage;
  name: string;
  speaking: boolean;
  onSpeak: () => void;
  streaming: boolean;
}) {
  const text = messageText(message);
  return (
    <div className="group animate-fade-in">
      <div className="mb-2 flex items-center gap-2">
        <LogoMark className="size-5 text-fg" />
        <span className="text-[13px] font-semibold text-fg">{name}</span>
        {text && !streaming && (
          <div className="ml-1 flex items-center opacity-100 transition-opacity duration-150 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
            <button
              type="button"
              onClick={onSpeak}
              className="inline-flex size-7 items-center justify-center rounded-sm text-muted hover:bg-surface-2 hover:text-fg"
              aria-label={speaking ? "Okumayı durdur" : "Sesli oku"}
              title={speaking ? "Okumayı durdur" : "Sesli oku"}
            >
              {speaking ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
            </button>
            <CopyButton text={text} />
          </div>
        )}
      </div>
      <div className="min-w-0">
        {message.parts.map((part, i) => {
          if (part.type === "text") return part.text ? <Markdown key={i} text={part.text} /> : null;
          if (part.type === "reasoning") return <Reasoning key={i} text={part.text} />;
          if (part.type.startsWith("tool-") || part.type === "dynamic-tool") {
            const p = part as unknown as AnyToolPart & { toolName?: string };
            return <ToolPart key={p.toolCallId ?? i} part={part.type === "dynamic-tool" ? { ...p, type: `tool-${p.toolName}` } : p} />;
          }
          if (part.type === "file" && part.mediaType?.startsWith("image/"))
            // eslint-disable-next-line @next/next/no-img-element
            return <img key={i} src={part.url} alt={part.filename ?? ""} className="my-2 max-h-80 rounded-lg border border-border" />;
          return null;
        })}
      </div>
    </div>
  );
}

export const ChatMessage = memo(function ChatMessage(props: {
  message: UIMessage;
  name: string;
  speaking: boolean;
  onSpeak: (id: string) => void;
  streaming: boolean;
}) {
  return props.message.role === "user" ? (
    <UserMessage message={props.message} />
  ) : (
    <AssistantMessage
      message={props.message}
      name={props.name}
      speaking={props.speaking}
      onSpeak={() => props.onSpeak(props.message.id)}
      streaming={props.streaming}
    />
  );
});

export function ThinkingIndicator({ name }: { name: string }) {
  return (
    <div className="animate-fade-in" role="status" aria-live="polite">
      <div className="mb-2 flex items-center gap-2">
        <LogoMark className="size-5 text-fg" />
        <span className="text-[13px] font-semibold text-fg">{name}</span>
      </div>
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <span className="flex gap-1">
          {[0, 1, 2].map((i) => (
            <span key={i} className="size-1.5 rounded-full bg-accent animate-pulse-dot" style={{ animationDelay: `${i * 0.18}s` }} />
          ))}
        </span>
        düşünüyor
      </div>
    </div>
  );
}

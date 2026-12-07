"use client";
import { memo, isValidElement, type ReactElement, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { BookOpen, ClipboardList, Database, Globe, Brain, Radio } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";
import { highlightCode } from "./sql-highlight";

// ── Kaynak etiketleri: [KB: ...] [Şema: ...] [Arıza #12] [Web: ...] [C4] [Hafıza: ...]
const SRC_RE = /\[(KB|Şema|Sema|Arıza|Ariza|Web|C4|Hafıza|Hafiza)((?:\s*[:#·-]\s*|\s+)[^\]\n]{0,160})?\](?!\()/g;
const KIND: Record<string, { key: string; label: string }> = {
  KB: { key: "kb", label: "KB" }, Şema: { key: "schema", label: "Şema" }, Sema: { key: "schema", label: "Şema" },
  Arıza: { key: "incident", label: "Arıza" }, Ariza: { key: "incident", label: "Arıza" }, Web: { key: "web", label: "Web" },
  C4: { key: "c4", label: "C4" }, Hafıza: { key: "memory", label: "Hafıza" }, Hafiza: { key: "memory", label: "Hafıza" },
};

function withSourceLinks(md: string) {
  // Kod bloklarına dokunma
  return md
    .split(/(```[\s\S]*?(?:```|$))/g)
    .map((seg, i) =>
      i % 2 === 1
        ? seg
        : seg.replace(SRC_RE, (_all, kind: string, rest?: string) => {
            const k = KIND[kind];
            const detail = (rest ?? "").replace(/^\s*[:·-]?\s*/, "").trim();
            const safe = detail.replace(/[[\]()]/g, " ").trim();
            const label = `${k.label}${safe ? (kind.startsWith("Ar") && /^#?\d/.test(safe) ? ` ${safe.startsWith("#") ? safe : "#" + safe}` : ` · ${safe}`) : ""}`;
            const url = k.key === "web" && /^https?:\/\//.test(detail) ? `#src-web|${encodeURIComponent(detail)}` : `#src-${k.key}`;
            return `[${label}](${url})`;
          }),
    )
    .join("");
}

const SRC_ICON = { kb: BookOpen, schema: Database, incident: ClipboardList, web: Globe, c4: Radio, memory: Brain } as const;

function SourceBadge({ kind, children, href }: { kind: keyof typeof SRC_ICON; children: ReactNode; href?: string }) {
  const Icon = SRC_ICON[kind] ?? BookOpen;
  const cls =
    "not-prose mx-0.5 inline-flex max-w-[260px] translate-y-[-1px] items-center gap-1 rounded-sm border border-border bg-surface-2 px-1.5 py-px align-middle text-[11px] font-medium leading-4 text-muted no-underline transition-colors duration-150";
  const inner = (
    <>
      <Icon className="size-3 shrink-0 text-accent-text" aria-hidden />
      <span className="truncate">{children}</span>
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls + " hover:border-border-strong hover:text-fg"} style={{ textDecoration: "none" }}>
      {inner}
    </a>
  ) : (
    <span className={cls}>{inner}</span>
  );
}

function nodeText(n: ReactNode): string {
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(nodeText).join("");
  if (isValidElement(n)) return nodeText((n.props as { children?: ReactNode }).children);
  return "";
}

export function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const lines = code.split("\n").length;
  return (
    <div className="my-4 overflow-hidden rounded-lg border border-border bg-code text-left">
      <div className="flex h-9 items-center justify-between border-b border-border pl-3 pr-1">
        <span className="font-mono text-[11px] uppercase tracking-wider text-subtle">
          {lang || "kod"}
          {lines > 1 && <span className="ml-2 normal-case tracking-normal">{lines} satır</span>}
        </span>
        <CopyButton text={code} />
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[13px] leading-6">
        <code>{highlightCode(code, lang)}</code>
      </pre>
    </div>
  );
}

const components: Components = {
  a({ href, children }) {
    if (href?.startsWith("#src-")) {
      const [k, url] = href.slice(5).split("|");
      return (
        <SourceBadge kind={k as keyof typeof SRC_ICON} href={url ? decodeURIComponent(url) : undefined}>
          {children}
        </SourceBadge>
      );
    }
    return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
  },
  pre({ children }) {
    const child = (Array.isArray(children) ? children[0] : children) as ReactElement<{ className?: string; children?: ReactNode }>;
    const lang = /language-([\w+-]+)/.exec(child?.props?.className ?? "")?.[1] ?? "";
    return <CodeBlock lang={lang} code={nodeText(child?.props?.children).replace(/\n$/, "")} />;
  },
  table({ children }) {
    return (
      <div className="table-wrap">
        <table>{children}</table>
      </div>
    );
  },
};

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="prose-rg">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {withSourceLinks(text)}
      </ReactMarkdown>
    </div>
  );
});

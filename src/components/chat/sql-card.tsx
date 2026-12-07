"use client";
import { AlertTriangle, ClipboardPaste, Eye, ShieldX, Terminal } from "lucide-react";
import type { SqlCardOutput } from "@/lib/ai/contracts";
import { CopyButton } from "@/components/ui/copy-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { highlightSql } from "./sql-highlight";
import { useChatActions } from "./chat-context";

export function SqlCard({ data, source }: { data: SqlCardOutput; source?: "generate_sql" | "sql_library" }) {
  const { openSqlPaste } = useChatActions();
  return (
    <div className={cn("my-3 overflow-hidden rounded-lg border bg-surface shadow-xs", data.ok ? "border-border" : "border-danger/40")}>
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Terminal className="size-4 shrink-0 text-accent-text" />
        <h4 className="min-w-0 flex-1 truncate text-[13px] font-semibold text-fg">{data.title || "SQL sorgusu"}</h4>
        {source === "sql_library" && <Badge tone="info">Kütüphane</Badge>}
        {!data.ok && (
          <Badge tone="danger"><ShieldX /> Reddedildi</Badge>
        )}
        {data.ok && <CopyButton text={data.sql} />}
      </div>
      <pre className={cn("max-h-[420px] overflow-auto bg-code p-3 font-mono text-[13px] leading-6", !data.ok && "opacity-60")}>
        <code>{highlightSql(data.sql)}</code>
      </pre>
      <div className="space-y-3 border-t border-border px-3 py-3 text-[13px] leading-6">
        {data.explanation && <p className="text-fg">{data.explanation}</p>}
        {data.expect && (
          <div className="flex gap-2 rounded-md bg-surface-2 px-3 py-2">
            <Eye className="mt-1 size-3.5 shrink-0 text-muted" />
            <p><span className="font-medium text-muted">Ne görmeyi beklersin: </span>{data.expect}</p>
          </div>
        )}
        {data.warnings?.length > 0 && (
          <ul className="space-y-1.5">
            {data.warnings.map((w, i) => (
              <li key={i} className={cn("flex gap-2 rounded-md px-3 py-1.5", data.ok ? "bg-warning-soft text-warning" : "bg-danger-soft text-danger")}>
                <AlertTriangle className="mt-1 size-3.5 shrink-0" />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        )}
        {data.ok && (
          <div className="flex justify-end">
            <Button size="sm" variant="secondary" onClick={() => openSqlPaste("Sonuç:\n")}>
              <ClipboardPaste /> Sonucu yapıştır
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

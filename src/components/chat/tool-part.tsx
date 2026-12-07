"use client";
import { useEffect, useState } from "react";
import { AlarmClock, AlertCircle, ChevronRight, ExternalLink, FileText, History, ListChecks, Loader2, Wrench } from "lucide-react";
import type { ReminderItem, RoutineTaskItem, TodayRoutineItem, IncidentDraft, RecallHit, SqlCardOutput, WebFetchOutput, WebResult } from "@/lib/ai/contracts";
import { TOOL_NAMES, REMINDER_TOOL_NAMES as RT } from "@/lib/ai/contracts";
import { formatDue, notifyRemindersChanged, patchReminder, requestNotificationPermission } from "@/components/reminders/utils";
import { cn } from "@/components/ui/cn";
import { SqlCard } from "./sql-card";
import { IncidentDraftCard } from "./incident-draft-card";

export type AnyToolPart = {
  type: string;
  toolCallId: string;
  state: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
};

const RUNNING: Record<string, string> = {
  [TOOL_NAMES.kbSearch]: "Bilgi tabanında arıyor…",
  [TOOL_NAMES.memoryRecall]: "Hafızayı tarıyor…",
  [TOOL_NAMES.incidentSearch]: "Geçmiş arızalara bakıyor…",
  [TOOL_NAMES.schemaLookup]: "Şemaya bakıyor…",
  [TOOL_NAMES.sqlLibrary]: "SQL kütüphanesine bakıyor…",
  [TOOL_NAMES.generateSql]: "SQL hazırlıyor…",
  [TOOL_NAMES.analyzeResult]: "Sonucu analiz ediyor…",
  [TOOL_NAMES.errorCodeLookup]: "Hata kodunu arıyor…",
  [TOOL_NAMES.webSearch]: "Web’de arıyor…",
  [TOOL_NAMES.webFetch]: "Sayfayı okuyor…",
  [TOOL_NAMES.saveIncident]: "Arıza kaydı hazırlıyor…",
  [RT.setReminder]: "Hatırlatıcı kuruyor…",
  [RT.listReminders]: "Hatırlatıcılara bakıyor…",
  [RT.cancelReminder]: "Hatırlatıcıyı iptal ediyor…",
  [RT.listRoutineTasks]: "Rutin görevlere bakıyor…",
  [RT.createRoutineTask]: "Rutin görev ekliyor…",
  [RT.completeRoutineTask]: "Görevi işaretliyor…",
};
const DONE: Record<string, string> = {
  [TOOL_NAMES.kbSearch]: "Bilgi tabanı",
  [TOOL_NAMES.schemaLookup]: "Şema kataloğu",
  [TOOL_NAMES.analyzeResult]: "Sonuç analizi",
  [TOOL_NAMES.errorCodeLookup]: "Hata kodu",
};

export function toolName(part: { type: string }) {
  return part.type.startsWith("tool-") ? part.type.slice(5) : part.type;
}

function StatusLine({ text, spinning = true }: { text: string; spinning?: boolean }) {
  return (
    <div className="my-1.5 flex items-center gap-2 text-[13px] text-muted animate-fade-in">
      {spinning ? <Loader2 className="size-3.5 animate-spin text-accent-text" /> : <Wrench className="size-3.5" />}
      <span>{text}</span>
    </div>
  );
}

function Collapsible({ title, icon, count, children }: { title: string; icon?: React.ReactNode; count?: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="my-1.5">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-1.5 text-[13px] text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg"
      >
        <ChevronRight className={cn("size-3.5 transition-transform duration-150", open && "rotate-90")} />
        {icon}
        <span>{title}</span>
        {count !== undefined && <span className="rounded-sm bg-surface-2 px-1.5 text-[11px] text-subtle">{count}</span>}
      </button>
      {open && <div className="ml-2 mt-1 border-l border-border pl-4 animate-fade-in">{children}</div>}
    </div>
  );
}

const KIND_TR: Record<RecallHit["kind"], string> = {
  incident: "Arıza", fact: "Bilgi", procedure: "Prosedür", message: "Mesaj", summary: "Özet",
};

function asArray<T>(o: unknown, key?: string): T[] {
  if (Array.isArray(o)) return o as T[];
  if (key && o && typeof o === "object" && Array.isArray((o as Record<string, unknown>)[key])) return (o as Record<string, T[]>)[key];
  return [];
}

export function ToolPart({ part }: { part: AnyToolPart }) {
  const name = toolName(part);
  if (part.state === "input-streaming" || part.state === "input-available" || part.state === "approval-requested" || part.state === "approval-responded")
    return <StatusLine text={RUNNING[name] ?? "Araç çalışıyor…"} />;
  if (part.state === "output-error")
    return (
      <div className="my-1.5 flex items-center gap-2 text-[13px] text-danger">
        <AlertCircle className="size-3.5" /> {RUNNING[name]?.replace("…", "") ?? name}: {part.errorText ?? "hata"}
      </div>
    );
  if (part.state !== "output-available") return null;

  const out = part.output;
  switch (name) {
    case TOOL_NAMES.generateSql:
    case TOOL_NAMES.sqlLibrary: {
      const cards = Array.isArray(out) ? (out as SqlCardOutput[]) : out && typeof out === "object" && "sql" in out ? [out as SqlCardOutput] : asArray<SqlCardOutput>(out, "items");
      return <>{cards.map((c, i) => <SqlCard key={i} data={c} source={name as "generate_sql" | "sql_library"} />)}</>;
    }
    case TOOL_NAMES.saveIncident:
      return out && typeof out === "object" && "id" in out ? <IncidentDraftCard draft={out as IncidentDraft} /> : null;
    case TOOL_NAMES.incidentSearch:
    case TOOL_NAMES.memoryRecall: {
      const hits = asArray<RecallHit>(out, "hits");
      if (!hits.length) return <StatusLine text="Hafızada ilgili kayıt bulunamadı" spinning={false} />;
      return (
        <Collapsible title="Hatırlananlar" icon={<History className="size-3.5" />} count={hits.length}>
          <ul className="space-y-2 py-1">
            {hits.map((h) => (
              <li key={h.kind + h.id} className="text-[13px]">
                <div className="flex items-center gap-2">
                  <span className="rounded-sm bg-surface-2 px-1.5 text-[11px] text-muted">{KIND_TR[h.kind] ?? h.kind}</span>
                  <span className="truncate font-medium text-fg">{h.title}</span>
                  <span className="ml-auto shrink-0 text-[11px] text-subtle">{formatDate(h.date)}</span>
                </div>
                {h.snippet && <p className="mt-0.5 line-clamp-2 text-muted">{h.snippet}</p>}
              </li>
            ))}
          </ul>
        </Collapsible>
      );
    }
    case TOOL_NAMES.webSearch: {
      const results = asArray<WebResult>(out, "results");
      if (!results.length) return <StatusLine text="Web’de sonuç bulunamadı" spinning={false} />;
      return (
        <div className="my-2 flex flex-wrap gap-1.5">
          {results.map((r) => (
            <a
              key={r.url}
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              title={r.snippet}
              className="inline-flex max-w-[280px] items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-xs text-muted transition-colors duration-150 hover:border-border-strong hover:text-fg"
            >
              <ExternalLink className="size-3 shrink-0" />
              <span className="truncate">{r.title || hostOf(r.url)}</span>
              <span className="shrink-0 text-subtle">{hostOf(r.url)}</span>
            </a>
          ))}
        </div>
      );
    }
    case TOOL_NAMES.webFetch: {
      const f = out as WebFetchOutput | undefined;
      if (!f?.url) return null;
      return (
        <div className="my-2">
          <a
            href={f.url}
            target="_blank"
            rel="noopener noreferrer"
            title={f.url}
            className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-xs text-muted transition-colors duration-150 hover:border-border-strong hover:text-fg"
          >
            <FileText className="size-3 shrink-0 text-accent-text" />
            <span className="shrink-0">Okundu:</span>
            <span className="truncate text-fg">{f.title || hostOf(f.url)}</span>
            <span className="shrink-0 text-subtle">{hostOf(f.url)}</span>
          </a>
        </div>
      );
    }
    case RT.setReminder:
      return out && typeof out === "object" && "dueAt" in out ? <ReminderCard r={out as ReminderItem} /> : null;
    case RT.createRoutineTask:
      return out && typeof out === "object" && "title" in out ? (
        <InfoCard icon={<ListChecks className="size-4" />} title="Rutin görev eklendi" text={`${(out as RoutineTaskItem).title} — ${(out as RoutineTaskItem).scheduleText}${(out as RoutineTaskItem).time ? ` ${(out as RoutineTaskItem).time}` : ""}`} />
      ) : null;
    case RT.completeRoutineTask:
      return out && typeof out === "object" && "title" in out ? <StatusLine text={`Görev işaretlendi: ${(out as TodayRoutineItem).title}`} spinning={false} /> : null;
    case RT.cancelReminder:
      return <StatusLine text="Hatırlatıcı iptal edildi" spinning={false} />;
    case RT.listReminders: {
      const list = asArray<ReminderItem>(out, "items");
      if (!list.length) return <StatusLine text="Bekleyen hatırlatıcı yok" spinning={false} />;
      return (
        <Collapsible title="Hatırlatıcılar" icon={<AlarmClock className="size-3.5" />} count={list.length}>
          <ul className="space-y-1 py-1 text-[13px]">{list.map((r) => <li key={r.id} className="flex gap-2"><span className="truncate text-fg">{r.title}</span><span className="ml-auto shrink-0 text-subtle">{formatDue(r.dueAt)}</span></li>)}</ul>
        </Collapsible>
      );
    }
    case RT.listRoutineTasks: {
      const list = asArray<RoutineTaskItem>(out, "items");
      if (!list.length) return <StatusLine text="Rutin görev yok" spinning={false} />;
      return (
        <Collapsible title="Rutin görevler" icon={<ListChecks className="size-3.5" />} count={list.length}>
          <ul className="space-y-1 py-1 text-[13px]">{list.map((t) => <li key={t.id} className="flex gap-2"><span className="truncate text-fg">{t.title}</span><span className="ml-auto shrink-0 text-subtle">{t.scheduleText}{t.time ? ` ${t.time}` : ""}</span></li>)}</ul>
        </Collapsible>
      );
    }
    default:
      return (
        <Collapsible title={DONE[name] ?? name} icon={<Wrench className="size-3.5" />}>
          <pre className="max-h-64 overflow-auto rounded-md bg-code p-2 font-mono text-[11px] leading-5 text-muted">
            {typeof out === "string" ? out : JSON.stringify(out, null, 2)}
          </pre>
        </Collapsible>
      );
  }
}

function InfoCard({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="my-2 flex items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2 text-[13px] animate-fade-in">
      <span className="text-accent-text">{icon}</span>
      <span className="font-medium text-fg">{title}:</span>
      <span className="min-w-0 truncate text-muted">{text}</span>
    </div>
  );
}

function ReminderCard({ r }: { r: ReminderItem }) {
  const [cancelled, setCancelled] = useState(false);
  useEffect(() => { requestNotificationPermission(); notifyRemindersChanged(); }, []);
  return (
    <div className="my-2 flex items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2 text-[13px] animate-fade-in">
      <AlarmClock className="size-4 shrink-0 text-accent-text" />
      <span className={cn("min-w-0 flex-1 truncate text-fg", cancelled && "line-through opacity-60")}>
        <span className="font-medium">Hatırlatıcı kuruldu:</span> {r.title} — {formatDue(r.dueAt)}
      </span>
      {cancelled ? <span className="text-[12px] text-subtle">İptal edildi</span> : (
        <button type="button" className="shrink-0 rounded px-2 py-1 text-[12px] text-muted hover:bg-surface-2 hover:text-danger"
          onClick={() => patchReminder(r.id, { status: "cancelled" }).then(() => { setCancelled(true); notifyRemindersChanged(); }).catch(() => {})}>İptal</button>
      )}
    </div>
  );
}

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}
export function formatDate(iso: string) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" });
}

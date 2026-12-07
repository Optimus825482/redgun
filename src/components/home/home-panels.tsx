"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlarmClock, Check, ListChecks, X } from "lucide-react";
import { toast } from "sonner";
import type { ReminderItem, TodayRoutineItem } from "@/lib/ai/contracts";
import { cn } from "@/components/ui/cn";
import { REMINDERS_CHANGED, patchReminder, relativeTime } from "@/components/reminders/utils";
import { useNow } from "./use-now";

function Panel({ title, icon, href, children }: { title: string; icon: React.ReactNode; href: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg border border-border bg-surface p-3.5 shadow-xs">
      <header className="mb-2 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-[13px] font-semibold text-fg"><span className="text-accent-text">{icon}</span>{title}</h2>
        <Link href={href} className="text-[12px] text-subtle hover:text-fg">Tümü</Link>
      </header>
      {children}
    </section>
  );
}

export function TodayRoutines() {
  const [items, setItems] = useState<TodayRoutineItem[] | null>(null);
  useEffect(() => {
    fetch("/api/routines/today", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).then(setItems).catch(() => setItems([]));
  }, []);

  async function toggle(it: TodayRoutineItem) {
    const done = it.runStatus === "done";
    setItems((p) => p?.map((x) => (x.id === it.id ? { ...x, runStatus: done ? null : "done" } : x)) ?? null);
    const res = await fetch(`/api/routines/${it.id}/runs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: done ? "undo" : "done" }) }).catch(() => null);
    if (!res?.ok) { toast.error("Güncellenemedi"); setItems((p) => p?.map((x) => (x.id === it.id ? it : x)) ?? null); }
  }

  return (
    <Panel title="Bugünün rutin görevleri" icon={<ListChecks className="size-4" />} href="/gorevler">
      {items === null ? (
        <div className="h-10 animate-pulse rounded bg-surface-2" />
      ) : items.length === 0 ? (
        <p className="py-2 text-[13px] text-muted">Bugün için rutin görev yok — <Link href="/gorevler" className="text-accent-text underline-offset-2 hover:underline">Görevler sayfasından ekleyebilirsin</Link></p>
      ) : (
        <ul className="space-y-0.5">
          {items.map((it) => {
            const done = it.runStatus === "done";
            return (
              <li key={it.id}>
                <button type="button" onClick={() => toggle(it)} role="checkbox" aria-checked={done} className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-1.5 text-left hover:bg-surface-2">
                  <span className={cn("inline-flex size-[18px] shrink-0 items-center justify-center rounded border", done ? "border-success bg-success text-white" : "border-border-strong")}>{done && <Check className="size-3" strokeWidth={3} />}</span>
                  <span className={cn("min-w-0 flex-1 text-[13px] leading-snug", done ? "text-subtle line-through" : "text-fg")}>{it.title}</span>
                  <span className="shrink-0 text-[11px] text-subtle">{it.scheduleText}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export function UpcomingReminders() {
  const [items, setItems] = useState<ReminderItem[] | null>(null);
  const now = useNow(60000);
  const load = useCallback(() => {
    fetch("/api/reminders?status=pending", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).then(setItems).catch(() => setItems([]));
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(REMINDERS_CHANGED, load);
    return () => window.removeEventListener(REMINDERS_CHANGED, load);
  }, [load]);

  async function cancel(id: number) {
    setItems((p) => p?.filter((x) => x.id !== id) ?? null);
    try { await patchReminder(id, { status: "cancelled" }); } catch { toast.error("İptal edilemedi"); load(); }
  }

  return (
    <Panel title="Yaklaşan hatırlatıcılar" icon={<AlarmClock className="size-4" />} href="/gorevler?sekme=hatirlaticilar">
      {items === null ? (
        <div className="h-10 animate-pulse rounded bg-surface-2" />
      ) : items.length === 0 ? (
        <p className="py-2 text-[13px] text-muted">Bekleyen hatırlatıcı yok.</p>
      ) : (
        <ul className="space-y-0.5">
          {items.slice(0, 5).map((r) => (
            <li key={r.id} className="flex min-h-10 items-center gap-2 rounded-md px-1.5 hover:bg-surface-2">
              <span className="min-w-0 flex-1 truncate text-[13px] text-fg">{r.title}</span>
              {r.createdBy === "assistant" && <span className="shrink-0 rounded-sm bg-accent-soft px-1.5 text-[10px] font-medium text-accent-text">Asistan</span>}
              <span className="shrink-0 text-[11px] text-subtle">{now ? relativeTime(r.dueAt, now.getTime()) : ""}</span>
              <button type="button" onClick={() => cancel(r.id)} className="inline-flex size-7 shrink-0 items-center justify-center rounded text-subtle hover:text-danger" aria-label="İptal et" title="İptal et"><X className="size-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

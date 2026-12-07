"use client";
import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { RoutineSchedule, RoutineTaskItem } from "@/lib/ai/contracts";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Field, Toggle, inputCls } from "@/components/settings/ui";

const DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"]; // index 0 = Pzt -> değer 1..7 (ISO)
type Kind = RoutineSchedule["type"];

export function RoutinesTab() {
  const [items, setItems] = useState<RoutineTaskItem[] | null>(null);
  const [editing, setEditing] = useState<RoutineTaskItem | "new" | null>(null);

  const load = useCallback(() => {
    fetch("/api/routines", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).then(setItems).catch(() => setItems([]));
  }, []);
  useEffect(load, [load]);

  async function toggle(t: RoutineTaskItem, active: boolean) {
    setItems((p) => p?.map((x) => (x.id === t.id ? { ...x, active } : x)) ?? null);
    const r = await fetch(`/api/routines/${t.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active }) }).catch(() => null);
    if (!r?.ok) { toast.error("Güncellenemedi"); load(); }
  }
  async function remove(t: RoutineTaskItem) {
    if (!confirm(`“${t.title}” silinsin mi?`)) return;
    const r = await fetch(`/api/routines/${t.id}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) { toast.success("Silindi"); load(); } else toast.error("Silinemedi");
  }

  return (
    <div className="space-y-3">
      {editing === null && <div className="flex justify-end"><Button variant="primary" onClick={() => setEditing("new")}><Plus /> Görev ekle</Button></div>}
      {editing !== null && <RoutineForm task={editing === "new" ? null : editing} onDone={() => { setEditing(null); load(); }} />}
      {items === null ? <div className="h-20 animate-pulse rounded-lg bg-surface-2" /> : items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-[13px] text-muted">Henüz rutin görev yok.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((t) => (
            <li key={t.id} className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3.5">
              <div className={cn("min-w-0 flex-1", !t.active && "opacity-60")}>
                <p className="truncate text-[14px] font-medium text-fg">{t.title}</p>
                {t.description && <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{t.description}</p>}
                <p className="mt-1 text-[12px] text-subtle">{t.scheduleText}{t.time ? ` · ${t.time}` : ""}{t.remind ? " · hatırlatmalı" : ""}</p>
              </div>
              <button type="button" role="switch" aria-checked={t.active} aria-label="Aktif" onClick={() => toggle(t, !t.active)}
                className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors", t.active ? "bg-accent" : "bg-border-strong")}>
                <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow-xs transition-all", t.active ? "left-[18px]" : "left-0.5")} />
              </button>
              <Button size="icon-sm" variant="ghost" aria-label="Düzenle" onClick={() => setEditing(t)}><Pencil /></Button>
              <Button size="icon-sm" variant="ghost" aria-label="Sil" onClick={() => remove(t)}><Trash2 /></Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RoutineForm({ task, onDone }: { task: RoutineTaskItem | null; onDone: () => void }) {
  const s = task?.schedule;
  const [title, setTitle] = useState(task?.title ?? "");
  const [desc, setDesc] = useState(task?.description ?? "");
  const [kind, setKind] = useState<Kind>(s?.type ?? "daily");
  const [days, setDays] = useState<number[]>(s?.type === "weekly" ? s.days : [1]);
  const [monthDay, setMonthDay] = useState(s?.type === "monthly" ? s.day : 1);
  const [date, setDate] = useState(s?.type === "once" ? s.date : "");
  const [time, setTime] = useState(task?.time ?? "");
  const [remind, setRemind] = useState(task?.remind ?? false);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!title.trim()) return toast.error("Başlık gerekli");
    if (kind === "weekly" && !days.length) return toast.error("En az bir gün seç");
    if (kind === "once" && !date) return toast.error("Tarih seç");
    const schedule: RoutineSchedule = kind === "daily" ? { type: "daily" } : kind === "weekly" ? { type: "weekly", days: [...days].sort() } : kind === "monthly" ? { type: "monthly", day: monthDay } : { type: "once", date };
    setBusy(true);
    const body = { title: title.trim(), description: desc.trim() || undefined, schedule, time: time || undefined, remind: remind && !!time };
    const r = await fetch(task ? `/api/routines/${task.id}` : "/api/routines", { method: task ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (r?.ok) { toast.success(task ? "Görev güncellendi" : "Görev eklendi"); onDone(); } else toast.error("Kaydedilemedi");
  }

  return (
    <div className="space-y-4 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-[15px] font-semibold text-fg">{task ? "Görevi düzenle" : "Görev ekle"}</h2>
      <Field label="Başlık"><input className={inputCls} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Açıklama (isteğe bağlı)"><input className={inputCls} value={desc} maxLength={300} onChange={(e) => setDesc(e.target.value)} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tekrar">
          <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            <option value="daily">Her gün</option><option value="weekly">Haftalık</option><option value="monthly">Aylık</option><option value="once">Tek sefer</option>
          </select>
        </Field>
        <Field label="Saat (isteğe bağlı)"><input type="time" className={inputCls} value={time} onChange={(e) => setTime(e.target.value)} /></Field>
      </div>
      {kind === "weekly" && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Günler">
          {DAYS.map((d, i) => {
            const v = i + 1; const on = days.includes(v);
            return <button key={d} type="button" aria-pressed={on} onClick={() => setDays(on ? days.filter((x) => x !== v) : [...days, v])}
              className={cn("h-9 min-w-11 rounded-md border px-3 text-[13px] font-medium", on ? "border-accent bg-accent-soft text-accent-text" : "border-border text-muted hover:text-fg")}>{d}</button>;
          })}
        </div>
      )}
      {kind === "monthly" && <Field label="Ayın günü"><input type="number" min={1} max={31} className={inputCls} value={monthDay} onChange={(e) => setMonthDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))} /></Field>}
      {kind === "once" && <Field label="Tarih"><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Toggle checked={remind && !!time} disabled={!time} onChange={setRemind} label="Saatinde hatırlat" />
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onDone}>Vazgeç</Button>
          <Button variant="primary" disabled={busy} onClick={save}>Kaydet</Button>
        </div>
      </div>
    </div>
  );
}

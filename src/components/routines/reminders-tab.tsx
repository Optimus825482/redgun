"use client";
import { useCallback, useEffect, useState } from "react";
import { Bell, Plus, X } from "lucide-react";
import { toast } from "sonner";
import type { ReminderItem } from "@/lib/ai/contracts";
import { Button } from "@/components/ui/button";
import { Field, inputCls } from "@/components/settings/ui";
import { REMINDERS_CHANGED, formatDue, istanbulLocalToIso, notifyRemindersChanged, patchReminder, requestNotificationPermission } from "@/components/reminders/utils";

const STATUS_TR: Record<string, string> = { done: "Tamamlandı", cancelled: "İptal edildi", fired: "Zamanı geldi", pending: "Bekliyor" };

export function RemindersTab() {
  const [items, setItems] = useState<ReminderItem[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [perm, setPerm] = useState<string>("granted");
  useEffect(() => { if (typeof Notification !== "undefined") setPerm(Notification.permission); }, []);

  const load = useCallback(() => {
    fetch("/api/reminders?status=all", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).then(setItems).catch(() => setItems([]));
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(REMINDERS_CHANGED, load);
    return () => window.removeEventListener(REMINDERS_CHANGED, load);
  }, [load]);

  async function cancel(id: number) {
    try { await patchReminder(id, { status: "cancelled" }); notifyRemindersChanged(); } catch { toast.error("İptal edilemedi"); }
  }

  const pending = (items ?? []).filter((r) => r.status === "pending");
  const past = (items ?? []).filter((r) => r.status !== "pending").sort((a, b) => b.dueAt.localeCompare(a.dueAt)).slice(0, 20);

  const row = (r: ReminderItem, canCancel: boolean) => (
    <li key={r.id} className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-medium text-fg">{r.title}</p>
        {r.note && <p className="truncate text-[13px] text-muted">{r.note}</p>}
        <p className="mt-0.5 text-[12px] text-subtle">{formatDue(r.dueAt)}{canCancel ? "" : ` · ${STATUS_TR[r.status]}`}</p>
      </div>
      {r.createdBy === "assistant" && <span className="rounded-sm bg-accent-soft px-1.5 text-[10px] font-medium text-accent-text">Asistan</span>}
      {canCancel && <Button size="icon-sm" variant="ghost" aria-label="İptal et" onClick={() => cancel(r.id)}><X /></Button>}
    </li>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-2">
        {perm === "default" && <Button variant="outline" onClick={async () => { await requestNotificationPermission(); setPerm(Notification.permission); }}><Bell /> Bildirimlere izin ver</Button>}
        {!adding && <Button variant="primary" onClick={() => setAdding(true)}><Plus /> Hatırlatıcı ekle</Button>}
      </div>
      {adding && <ReminderForm onDone={() => { setAdding(false); load(); notifyRemindersChanged(); }} />}
      {items === null ? <div className="h-20 animate-pulse rounded-lg bg-surface-2" /> : (
        <>
          <section>
            <h2 className="mb-2 text-[12px] font-medium uppercase tracking-wider text-subtle">Bekleyen</h2>
            {pending.length ? <ul className="space-y-2">{pending.map((r) => row(r, true))}</ul> : <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted">Bekleyen hatırlatıcı yok.</p>}
          </section>
          {past.length > 0 && (
            <section>
              <h2 className="mb-2 text-[12px] font-medium uppercase tracking-wider text-subtle">Geçmiş</h2>
              <ul className="space-y-2 opacity-80">{past.map((r) => row(r, false))}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function ReminderForm({ onDone }: { onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [at, setAt] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!title.trim() || !at) return toast.error("Başlık ve tarih/saat gerekli");
    setBusy(true);
    const r = await fetch("/api/reminders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: title.trim(), note: note.trim() || undefined, dueAt: istanbulLocalToIso(at) }) }).catch(() => null);
    setBusy(false);
    if (r?.ok) { toast.success("Hatırlatıcı eklendi"); requestNotificationPermission(); onDone(); } else toast.error("Kaydedilemedi");
  }
  return (
    <div className="space-y-4 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-[15px] font-semibold text-fg">Hatırlatıcı ekle</h2>
      <Field label="Başlık"><input className={inputCls} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Not (isteğe bağlı)"><input className={inputCls} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></Field>
      <Field label="Tarih ve saat (İstanbul)"><input type="datetime-local" className={inputCls} value={at} onChange={(e) => setAt(e.target.value)} /></Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>Vazgeç</Button>
        <Button variant="primary" disabled={busy} onClick={save}>Kaydet</Button>
      </div>
    </div>
  );
}

"use client";
import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Ban, Download, RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { listMemory, markMemory, type MemRow } from "@/lib/settings/actions";
import { Card, inputCls, useAction } from "./ui";

export type MemStats = { messages: number; conversations: number; confirmed: number; drafts: number; facts: number; procedures: number; embeddings: number; pending: number };

export function MemorySettings({ stats }: { stats: MemStats }) {
  const items: Array<[string, number]> = [
    ["Mesaj", stats.messages], ["Sohbet", stats.conversations], ["Arıza (onaylı)", stats.confirmed], ["Arıza (taslak)", stats.drafts],
    ["Gerçek", stats.facts], ["Prosedür", stats.procedures], ["Embedding", stats.embeddings], ["Bekleyen kuyruk", stats.pending],
  ];
  return (
    <>
      <Card title="Hafıza durumu" actions={<a href="/api/settings/export" download><Button size="sm"><Download /> Hafızayı dışa aktar (JSON)</Button></a>}>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {items.map(([l, n]) => (
            <div key={l} className="rounded-md border border-border bg-bg px-3 py-2.5">
              <dt className="text-[12px] text-subtle">{l}</dt>
              <dd className="text-lg font-semibold tabular-nums text-fg">{n.toLocaleString("tr-TR")}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <MemList kind="fact" title="Gerçekler" />
      <MemList kind="procedure" title="Prosedürler" />
    </>
  );
}

function MemList({ kind, title }: { kind: "fact" | "procedure"; title: string }) {
  const { run, busy } = useAction();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<MemRow[] | null>(null);

  const load = useCallback(async (query: string) => {
    const r = await listMemory(kind, query).catch(() => null);
    setRows(r?.ok ? r.rows : []);
  }, [kind]);
  useEffect(() => { const t = setTimeout(() => load(q), 250); return () => clearTimeout(t); }, [q, load]);

  async function mark(id: number, patch: { invalidated?: boolean; verified?: boolean }) {
    const r = await run(() => markMemory(kind, id, patch), "Güncellendi", false);
    if (r?.ok) load(q);
  }

  return (
    <Card title={title} desc="Kayıtlar silinmez; yalnızca geçersiz işaretlenir ve aramalarda kullanılmaz.">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
        <input className={`${inputCls} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ara…" aria-label={`${title} ara`} />
      </div>
      <ul className="divide-y divide-border">
        {rows === null && <li className="py-4 text-[13px] text-subtle">Yükleniyor…</li>}
        {rows?.length === 0 && <li className="py-4 text-[13px] text-subtle">Kayıt bulunamadı.</li>}
        {rows?.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className={`min-w-0 flex-1 ${r.invalidated ? "opacity-60" : ""}`}>
              <p className="text-[14px] font-medium text-fg">{r.title}</p>
              <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-[13px] text-muted">{r.body}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                <span className="text-[12px] text-subtle">{r.meta}</span>
                {r.invalidated && <Badge tone="danger">Geçersiz</Badge>}
                {r.verified && <Badge tone="success">Doğrulandı</Badge>}
              </div>
            </div>
            <div className="flex shrink-0 gap-1">
              {kind === "procedure" && !r.verified && !r.invalidated && <Button size="sm" variant="outline" disabled={busy} onClick={() => mark(r.id, { verified: true })}><BadgeCheck /> Doğrula</Button>}
              {r.invalidated
                ? <Button size="sm" variant="outline" disabled={busy} onClick={() => mark(r.id, { invalidated: false })}><RotateCcw /> Geri al</Button>
                : <Button size="sm" variant="outline" disabled={busy} onClick={() => mark(r.id, { invalidated: true })}><Ban /> Geçersiz işaretle</Button>}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

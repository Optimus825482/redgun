"use client";
import { useEffect, useMemo, useState } from "react";
import { Ban, ClipboardList, Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import type { IncidentListItem } from "@/lib/ai/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/components/ui/cn";
import { highlightSql } from "@/components/chat/sql-highlight";

type Incident = IncidentListItem & { sqls?: Array<{ title?: string; sql: string }>; invalidated?: boolean };

const OUTCOME = {
  solved: { label: "Çözüldü", tone: "success", bar: "bg-success" },
  partial: { label: "Kısmen", tone: "warning", bar: "bg-warning" },
  unsolved: { label: "Çözülmedi", tone: "danger", bar: "bg-danger" },
} as const;

const select =
  "h-10 rounded-md border border-border bg-surface px-3 text-[13px] text-fg transition-colors duration-150 hover:border-border-strong focus:border-border-strong focus:outline-none";

function fmt(iso: string) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
}

export function IncidentsBrowser() {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Incident[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [mod, setMod] = useState("");
  const [outcome, setOutcome] = useState("");
  const [status, setStatus] = useState<"" | "draft" | "confirmed">("");
  const [selected, setSelected] = useState<Incident | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/incidents?q=${encodeURIComponent(q.trim())}`, { signal: ctrl.signal, cache: "no-store" });
        if (!res.ok) throw new Error();
        setItems((await res.json()) as Incident[]);
        setFailed(false);
      } catch (e) {
        if ((e as Error).name !== "AbortError") { setItems([]); setFailed(true); }
      }
    }, 250);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q]);

  const modules = useMemo(() => Array.from(new Set((items ?? []).map((i) => i.module).filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b, "tr")), [items]);
  const filtered = useMemo(
    () => (items ?? []).filter((i) => !i.invalidated && (!mod || i.module === mod) && (!outcome || i.outcome === outcome) && (!status || i.status === status)),
    [items, mod, outcome, status],
  );

  async function invalidate(inc: Incident) {
    const res = await fetch(`/api/incidents/${inc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invalidated: true }),
    }).catch(() => null);
    if (!res?.ok) { toast.error("İşaretlenemedi"); return; }
    setItems((p) => p?.filter((x) => x.id !== inc.id) ?? null);
    setSelected(null);
    toast.success(`Arıza #${inc.id} geçersiz işaretlendi`);
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 py-8 md:px-8">
        <header className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight text-fg">Arıza Kayıtları</h1>
          <p className="text-[13px] text-muted">Geçmişte çözülen sorunlar, kök nedenleri ve kullanılan SQL’ler. Asistan bunları hatırlar.</p>
        </header>

        <div className="mt-6 flex flex-col gap-2 md:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Belirti, hata kodu, tablo, çözüm…"
              aria-label="Arıza kayıtlarında ara"
              className="h-10 w-full rounded-md border border-border bg-surface pl-9 pr-3 text-[14px] text-fg placeholder:text-subtle transition-colors duration-150 hover:border-border-strong focus:border-border-strong focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-3 gap-2 md:flex">
            <select className={select} value={mod} onChange={(e) => setMod(e.target.value)} aria-label="Modül">
              <option value="">Tüm modüller</option>
              {modules.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <select className={select} value={outcome} onChange={(e) => setOutcome(e.target.value)} aria-label="Sonuç">
              <option value="">Tüm sonuçlar</option>
              <option value="solved">Çözüldü</option>
              <option value="partial">Kısmen</option>
              <option value="unsolved">Çözülmedi</option>
            </select>
            <select className={select} value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Durum">
              <option value="">Taslak + onaylı</option>
              <option value="confirmed">Onaylı</option>
              <option value="draft">Taslak</option>
            </select>
          </div>
        </div>

        <div className="mt-6">
          {items === null ? (
            <div className="flex justify-center py-16 text-muted"><Loader2 className="size-5 animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-border px-6 py-16 text-center">
              <ClipboardList className="size-6 text-subtle" />
              <p className="mt-3 text-[14px] font-medium text-fg">{failed ? "Kayıtlar yüklenemedi" : "Kayıt bulunamadı"}</p>
              <p className="mt-1 max-w-sm text-[13px] text-muted">
                {failed ? "Sunucuya ulaşılamadı, biraz sonra tekrar dene." : "Bir arızayı sohbette çözdüğünde asistan kayıt önerir; onayladığında burada görünür."}
              </p>
            </div>
          ) : (
            <ul className="grid gap-2">
              {filtered.map((i) => {
                const o = OUTCOME[i.outcome] ?? OUTCOME.solved;
                return (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(i)}
                      className="group relative flex w-full items-start gap-4 overflow-hidden rounded-lg border border-border bg-surface px-4 py-3.5 pl-5 text-left shadow-xs transition-colors duration-150 hover:border-border-strong hover:bg-surface-2"
                    >
                      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-[3px]", o.bar)} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-subtle">#{i.id}</span>
                          {i.module && <Badge tone="accent">{i.module}</Badge>}
                          {i.errorCode && <Badge className="font-mono">{i.errorCode}</Badge>}
                          {i.status === "draft" && <Badge tone="warning">Taslak</Badge>}
                        </div>
                        <p className="mt-1.5 truncate text-[14px] font-medium text-fg">{i.title}</p>
                        <p className="mt-0.5 line-clamp-1 text-[13px] text-muted">{i.symptom}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <Badge tone={o.tone}>{o.label}</Badge>
                        <span className="text-[11px] text-subtle">{fmt(i.occurredAt)}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {selected && <IncidentDrawer inc={selected} onClose={() => setSelected(null)} onInvalidate={invalidate} />}
    </div>
  );
}

function IncidentDrawer({ inc, onClose, onInvalidate }: { inc: Incident; onClose: () => void; onInvalidate: (i: Incident) => void }) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const o = OUTCOME[inc.outcome] ?? OUTCOME.solved;

  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section className="space-y-1.5">
      <h3 className="text-[11px] font-medium uppercase tracking-wider text-subtle">{title}</h3>
      {children}
    </section>
  );

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="inc-title">
      <div className="absolute inset-0 bg-black/50 animate-fade-in" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-xl flex-col border-l border-border bg-surface shadow-lg animate-slide-in-right pt-safe">
        <div className="flex items-start gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-subtle">Arıza #{inc.id}</span>
              <Badge tone={o.tone}>{o.label}</Badge>
              {inc.status === "draft" && <Badge tone="warning">Taslak</Badge>}
            </div>
            <h2 id="inc-title" className="mt-1.5 text-base font-semibold leading-6 text-fg">{inc.title}</h2>
            <p className="mt-1 text-xs text-muted">{fmt(inc.occurredAt)}</p>
          </div>
          <button type="button" onClick={onClose} className="inline-flex size-10 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" aria-label="Kapat">
            <X className="size-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5 text-[14px] leading-6">
          <div className="flex flex-wrap gap-1.5">
            {inc.module && <Badge tone="accent">{inc.module}</Badge>}
            {inc.errorCode && <Badge className="font-mono">{inc.errorCode}</Badge>}
            {inc.tables?.map((t) => <Badge key={t} className="font-mono">{t}</Badge>)}
          </div>
          <Section title="Belirti"><p className="whitespace-pre-wrap text-fg">{inc.symptom}</p></Section>
          {inc.rootCause && <Section title="Kök neden"><p className="whitespace-pre-wrap text-fg">{inc.rootCause}</p></Section>}
          {inc.resolution && <Section title="Çözüm"><p className="whitespace-pre-wrap text-fg">{inc.resolution}</p></Section>}
          {inc.sqls && inc.sqls.length > 0 && (
            <Section title="SQL’ler">
              <div className="space-y-3">
                {inc.sqls.map((s, i) => (
                  <div key={i} className="overflow-hidden rounded-lg border border-border bg-code">
                    <div className="flex h-9 items-center justify-between border-b border-border pl-3 pr-1">
                      <span className="truncate text-xs text-muted">{s.title || `Sorgu ${i + 1}`}</span>
                      <CopyButton text={s.sql} />
                    </div>
                    <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-5"><code>{highlightSql(s.sql)}</code></pre>
                  </div>
                ))}
              </div>
            </Section>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3 pb-safe">
          {confirming ? (
            <>
              <span className="mr-auto text-[13px] text-muted">Asistan bu kaydı artık kullanmayacak. Emin misin?</span>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Vazgeç</Button>
              <Button size="sm" variant="danger" onClick={() => onInvalidate(inc)}><Ban /> Geçersiz işaretle</Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}><Ban /> Geçersiz işaretle</Button>
          )}
        </div>
      </aside>
    </div>
  );
}

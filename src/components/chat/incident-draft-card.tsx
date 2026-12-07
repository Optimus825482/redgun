"use client";
import { useState } from "react";
import { Check, ClipboardList, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import type { IncidentDraft } from "@/lib/ai/contracts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const OUTCOMES: Array<{ v: IncidentDraft["outcome"]; l: string }> = [
  { v: "solved", l: "Çözüldü" },
  { v: "partial", l: "Kısmen" },
  { v: "unsolved", l: "Çözülmedi" },
];

const field =
  "w-full rounded-md border border-border bg-bg px-2.5 py-2 text-[13px] text-fg placeholder:text-subtle transition-colors duration-150 hover:border-border-strong focus:border-border-strong focus:outline-none";

export function IncidentDraftCard({ draft }: { draft: IncidentDraft }) {
  const [d, setD] = useState(draft);
  const [state, setState] = useState<"edit" | "saving" | "saved" | "dismissed">("edit");
  const set = <K extends keyof IncidentDraft>(k: K, v: IncidentDraft[K]) => setD((p) => ({ ...p, [k]: v }));

  async function save() {
    setState("saving");
    const res = await fetch(`/api/incidents/${d.id}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(d),
    }).catch(() => null);
    if (res?.ok) {
      setState("saved");
      toast.success("Arıza kaydı kaydedildi");
    } else {
      setState("edit");
      toast.error("Kayıt yapılamadı");
    }
  }

  if (state === "dismissed")
    return <p className="my-2 text-xs text-subtle">Arıza kaydı önerisi kaydedilmedi.</p>;

  if (state === "saved")
    return (
      <div className="my-3 flex items-center gap-2 rounded-lg border border-success/30 bg-success-soft px-3 py-2.5 text-[13px] text-success">
        <Check className="size-4" /> Arıza #{d.id} kaydedildi — “{d.title}”
      </div>
    );

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <ClipboardList className="size-4 text-accent-text" />
        <h4 className="flex-1 text-[13px] font-semibold">Arıza kaydı önerisi</h4>
        <Badge tone="warning">Taslak</Badge>
      </div>
      <div className="grid gap-3 p-3 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle">Başlık</span>
          <input className={field} value={d.title} onChange={(e) => set("title", e.target.value)} />
        </label>
        <label>
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle">Modül</span>
          <input className={field} value={d.module ?? ""} onChange={(e) => set("module", e.target.value || null)} placeholder="Eczane, LBYS, C4…" />
        </label>
        <label>
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle">Hata kodu</span>
          <input className={field + " font-mono"} value={d.errorCode ?? ""} onChange={(e) => set("errorCode", e.target.value || null)} />
        </label>
        <label className="sm:col-span-2">
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle">Belirti</span>
          <textarea className={field} rows={2} value={d.symptom} onChange={(e) => set("symptom", e.target.value)} />
        </label>
        <label className="sm:col-span-2">
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle">Kök neden</span>
          <textarea className={field} rows={2} value={d.rootCause ?? ""} onChange={(e) => set("rootCause", e.target.value || null)} />
        </label>
        <label className="sm:col-span-2">
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle">Çözüm</span>
          <textarea className={field} rows={3} value={d.resolution ?? ""} onChange={(e) => set("resolution", e.target.value || null)} />
        </label>
        <label className="sm:col-span-2">
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle">Tablolar (virgülle)</span>
          <input
            className={field + " font-mono"}
            value={d.tables.join(", ")}
            onChange={(e) => set("tables", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))}
          />
        </label>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle">Sonuç</legend>
          <div className="inline-flex rounded-md border border-border bg-bg p-0.5">
            {OUTCOMES.map((o) => (
              <button
                key={o.v}
                type="button"
                onClick={() => set("outcome", o.v)}
                aria-pressed={d.outcome === o.v}
                className={
                  "h-8 rounded-[5px] px-3 text-[13px] transition-colors duration-150 " +
                  (d.outcome === o.v ? "bg-surface-2 text-fg shadow-xs" : "text-muted hover:text-fg")
                }
              >
                {o.l}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="flex justify-end gap-2 border-t border-border px-3 py-2.5">
        <Button size="sm" variant="ghost" onClick={() => setState("dismissed")} disabled={state === "saving"}>
          <X /> Vazgeç
        </Button>
        <Button size="sm" variant="primary" onClick={save} disabled={state === "saving" || !d.title.trim()}>
          {state === "saving" ? <Loader2 className="animate-spin" /> : <Check />} Kaydet
        </Button>
      </div>
    </div>
  );
}

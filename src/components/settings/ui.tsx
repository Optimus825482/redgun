"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cn } from "@/components/ui/cn";

export const inputCls =
  "h-10 w-full rounded-md border border-border bg-bg px-3 text-[13px] text-fg placeholder:text-subtle transition-colors duration-150 hover:border-border-strong focus:border-border-strong focus:outline-none disabled:opacity-60";
export const selectCls = inputCls;

export function Card({ title, desc, actions, children, className }: { title?: string; desc?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border border-border bg-surface p-4 sm:p-5", className)}>
      {(title || actions) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold text-fg">{title}</h2>}
            {desc && <p className="mt-1 text-[13px] leading-relaxed text-muted">{desc}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="text-[12px] font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="block text-[12px] leading-snug text-subtle">{hint}</span>}
    </label>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warning" | "danger" | "success"; children: React.ReactNode }) {
  const t = { info: "bg-info-soft text-info", warning: "bg-warning-soft text-warning", danger: "bg-danger-soft text-danger", success: "bg-success-soft text-success" }[tone];
  return <div className={cn("rounded-md px-3 py-2.5 text-[13px] leading-relaxed", t)}>{children}</div>;
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-fg">
      <button
        type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors duration-150 disabled:opacity-50", checked ? "bg-accent" : "bg-border-strong")}
      >
        <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow-xs transition-all duration-150", checked ? "left-[18px]" : "left-0.5")} />
      </button>
      {label}
    </label>
  );
}

type Res = { ok: true } | { ok: false; error: string };

/** Server action çalıştırır: toast + sayfa verisini yeniler. */
export function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState(false);
  async function run<T extends Res>(fn: () => Promise<T>, okMsg?: string, refresh = true): Promise<T | null> {
    setBusy(true);
    try {
      const r = await fn();
      if (r.ok) { if (okMsg) toast.success(okMsg); if (refresh) start(() => router.refresh()); }
      else toast.error(r.error);
      return r;
    } catch {
      toast.error("İşlem tamamlanamadı; bağlantınızı kontrol edip yeniden deneyin");
      return null;
    } finally { setBusy(false); }
  }
  return { run, busy: busy || pending };
}

export function fmtDate(iso: string | Date | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—" : d.toLocaleString("tr-TR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

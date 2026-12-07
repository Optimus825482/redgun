import { cn } from "@/components/ui/cn";

/** Uygulama alt bilgisi: geliştirici ve telif. */
export function AppFooter({ className }: { className?: string }) {
  return (
    <footer className={cn("flex items-center justify-center gap-2 text-[11px] tracking-wide text-subtle", className)}>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="size-1.5 rounded-full bg-accent shadow-[0_0_6px_rgb(200_16_46/0.6)]" />
        <span className="font-semibold tracking-[0.18em] text-muted">REDGUN</span>
      </span>
      <span aria-hidden className="h-3 w-px bg-border-strong" />
      <span>
        Developed by <span className="font-medium text-fg/80">Erkan Erdem</span>
      </span>
      <span aria-hidden className="h-3 w-px bg-border-strong" />
      <span>© 2026</span>
    </footer>
  );
}

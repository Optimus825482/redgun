import { cn } from "./cn";

/** REDGUN işareti: nişangah halkası içinde soyut "R". */
export function LogoMark({ className, title = "REDGUN" }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" role="img" aria-label={title} className={cn("size-8", className)}>
      <circle cx="16" cy="16" r="12.5" stroke="var(--accent)" strokeWidth="1.75" />
      <path d="M16 1.5v5M16 25.5v5M1.5 16h5M25.5 16h5" stroke="var(--accent)" strokeWidth="1.75" strokeLinecap="round" />
      <path
        d="M12.5 21.5V10.5h4.25a3.25 3.25 0 0 1 0 6.5H12.5M16.5 17l3.5 4.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className="size-7 text-fg" />
      <span className="text-[15px] font-semibold tracking-[0.18em] text-fg">REDGUN</span>
    </span>
  );
}

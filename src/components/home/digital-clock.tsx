"use client";
import { fmtIst, istanbulParts, useNow } from "./use-now";

const pad = (n: number) => String(n).padStart(2, "0");

export function DigitalClock() {
  const now = useNow(1000);
  const p = now ? istanbulParts(now) : null;
  const colon = <span className="mx-0.5 inline-block animate-pulse text-accent-text [animation-duration:1s]" aria-hidden>:</span>;
  return (
    <div className="flex w-full min-w-0 flex-none flex-col py-5 sm:flex-1 items-center justify-center rounded-lg border border-border bg-[#0b0c0e] px-4 shadow-md sm:h-[248px] sm:py-0" role="timer" aria-label="Saat">
      <div className="font-mono text-[40px] font-medium leading-none tabular-nums tracking-tight text-[#f1f2f4] sm:text-[56px]" style={{ textShadow: "0 0 18px rgb(200 16 46 / 0.35)" }}>
        {p ? <>{pad(p.hour)}{colon}{pad(p.minute)}{colon}<span className="text-[#f2566c]">{pad(p.second)}</span></> : <span className="opacity-30">--:--:--</span>}
      </div>
      <div className="mt-4 text-[13px] text-[#9aa0a8] sm:text-sm">
        {now ? `${fmtIst(now, { weekday: "long" })}, ${fmtIst(now, { day: "numeric", month: "long", year: "numeric" })}` : "\u00A0"}
      </div>
    </div>
  );
}

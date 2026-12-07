"use client";
import { fmtIst, istanbulParts, useNow } from "./use-now";

const pad = (n: number) => String(n).padStart(2, "0");
const SERIF = { fontFamily: "Georgia, 'Times New Roman', serif" };

/** Kenar çubuğu için yaprak takvim + dijital saat (kompakt). */
export function SidebarClock() {
  const now = useNow(1000);
  const p = now ? istanbulParts(now) : null;
  const doy = p ? Math.round((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(p.year, 0, 0)) / 86400000) : 0;
  return (
    <div className="flex gap-2.5 select-none">
      {/* Yaprak takvim */}
      <div className="relative h-[92px] w-[74px] shrink-0" aria-label={now ? `Takvim: ${fmtIst(now, { dateStyle: "full" })}` : "Takvim"}>
        <div aria-hidden className="absolute inset-x-1 bottom-0 top-2 rounded-b bg-[#d9d3c4]" />
        <div aria-hidden className="absolute inset-x-0.5 bottom-[2px] top-1 rounded-b bg-[#e7e2d4]" />
        <div className="absolute inset-x-0 bottom-[4px] top-0 flex flex-col overflow-hidden rounded bg-[#faf7ef] shadow-sm">
          <div className="relative bg-[#B8202A] pb-0.5 pt-2.5 text-center text-[8px] font-semibold uppercase tracking-[0.06em] text-white">
            <span aria-hidden className="absolute left-2 top-[3px] size-[4px] rounded-full bg-[#faf7ef]" />
            <span aria-hidden className="absolute right-2 top-[3px] size-[4px] rounded-full bg-[#faf7ef]" />
            {p && now ? `${fmtIst(now, { month: "long" })} ${p.year}` : " "}
          </div>
          <div className="flex flex-1 flex-col items-center justify-center">
            <div className="text-[32px] font-bold leading-none text-[#1F2A44]" style={SERIF}>{p ? p.day : " "}</div>
            <div className="mt-0.5 text-[10px] font-bold text-[#B8202A]" style={SERIF}>{now ? fmtIst(now, { weekday: "long" }) : " "}</div>
          </div>
        </div>
      </div>
      {/* Dijital saat */}
      <div className="flex min-w-0 flex-1 flex-col justify-center rounded-md border border-border bg-[#0b0c0e] px-3 py-2 shadow-xs" role="timer" aria-label="Saat">
        <div className="font-mono text-[22px] font-medium leading-none tabular-nums tracking-tight text-[#f1f2f4]" style={{ textShadow: "0 0 14px rgb(200 16 46 / 0.35)" }}>
          {p ? (
            <>
              {pad(p.hour)}<span className="mx-px animate-pulse text-accent-text [animation-duration:1s]" aria-hidden>:</span>{pad(p.minute)}
              <span className="ml-1 align-top text-[12px] text-[#f2566c]">{pad(p.second)}</span>
            </>
          ) : <span className="opacity-30">--:--</span>}
        </div>
        <div className="mt-2 truncate text-[11px] text-[#9aa0a8]">{now ? fmtIst(now, { day: "numeric", month: "long", year: "numeric" }) : " "}</div>
        <div className="truncate text-[10.5px] text-[#6f757d]">{p ? `Yılın ${doy}. günü` : " "}</div>
      </div>
    </div>
  );
}

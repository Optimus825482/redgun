"use client";
import { fmtIst, istanbulParts, useNow } from "./use-now";

const pad = (n: number) => String(n).padStart(2, "0");
const SERIF = { fontFamily: "Georgia, 'Times New Roman', serif" };

/** Kenar çubuğu: logonun altındaki dijital saat (tarih takvim yaprağında). */
export function SidebarDigitalClock() {
  const now = useNow(1000);
  const p = now ? istanbulParts(now) : null;
  return (
    <div
      className="flex h-12 items-center justify-center rounded-md border border-border bg-[#0b0c0e] font-mono text-[26px] font-medium leading-none tabular-nums tracking-tight text-[#f1f2f4] shadow-xs select-none"
      style={{ textShadow: "0 0 14px rgb(200 16 46 / 0.35)" }}
      role="timer"
      aria-label={p ? `Saat ${pad(p.hour)}:${pad(p.minute)}` : "Saat"}
    >
      {p ? (
        <>
          {pad(p.hour)}<span className="mx-0.5 animate-pulse text-accent-text [animation-duration:1s]" aria-hidden>:</span>{pad(p.minute)}
          <span className="mx-0.5 animate-pulse text-accent-text [animation-duration:1s]" aria-hidden>:</span><span className="text-[#f2566c]">{pad(p.second)}</span>
        </>
      ) : <span className="opacity-30">--:--:--</span>}
    </div>
  );
}

/** Kenar çubuğu: yaprak takvim (sohbet listesinin altında). */
export function SidebarLeafCalendar() {
  const now = useNow(30000);
  const p = now ? istanbulParts(now) : null;
  const doy = p ? Math.round((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(p.year, 0, 0)) / 86400000) : 0;
  return (
    <div className="flex justify-center py-3 select-none">
      <div className="relative h-[124px] w-[112px]" aria-label={now ? `Takvim: ${fmtIst(now, { dateStyle: "full" })}` : "Takvim"}>
        <div aria-hidden className="absolute inset-x-1.5 bottom-0 top-2.5 rounded-b bg-[#d9d3c4]" />
        <div aria-hidden className="absolute inset-x-0.5 bottom-[2px] top-1.5 rounded-b bg-[#e7e2d4]" />
        <div className="absolute inset-x-0 bottom-[4px] top-0 flex flex-col overflow-hidden rounded bg-[#faf7ef] shadow-md">
          <div className="relative bg-[#B8202A] pb-1 pt-3 text-center text-[10px] font-semibold uppercase tracking-[0.12em] text-white">
            <span aria-hidden className="absolute left-3 top-1 size-[6px] rounded-full bg-[#faf7ef] shadow-[inset_0_1px_2px_rgb(0_0_0/0.4)]" />
            <span aria-hidden className="absolute right-3 top-1 size-[6px] rounded-full bg-[#faf7ef] shadow-[inset_0_1px_2px_rgb(0_0_0/0.4)]" />
            {p && now ? `${fmtIst(now, { month: "long" })} ${p.year}` : " "}
          </div>
          <div className="flex flex-1 flex-col items-center justify-center">
            <div className="text-[44px] font-bold leading-none text-[#1F2A44]" style={SERIF}>{p ? p.day : " "}</div>
            <div className="mt-0.5 text-[12px] font-bold text-[#B8202A]" style={SERIF}>{now ? fmtIst(now, { weekday: "long" }) : " "}</div>
          </div>
          <div className="mx-2.5 border-t border-dashed border-[#c9c2ae]" />
          <div className="py-1 text-center text-[9.5px] text-[#7b7868]">{p ? `Yılın ${doy}. günü` : " "}</div>
        </div>
      </div>
    </div>
  );
}

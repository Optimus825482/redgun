"use client";
import { fmtIst, istanbulParts, useNow } from "./use-now";

export function LeafCalendar() {
  const now = useNow(30000);
  const p = now ? istanbulParts(now) : null;
  const doy = p ? Math.round((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(p.year, 0, 0)) / 86400000) : 0;
  return (
    <div className="relative h-[216px] w-[176px] shrink-0 select-none sm:h-[248px] sm:w-[204px]" aria-label="Takvim">
      {/* alt kağıt katmanları */}
      <div aria-hidden className="absolute inset-x-2 bottom-0 top-3 rounded-b-md bg-[#d9d3c4] shadow-sm" />
      <div aria-hidden className="absolute inset-x-1 bottom-[3px] top-2 rounded-b-md bg-[#e7e2d4]" />
      <div className="absolute inset-x-0 bottom-[6px] top-0 flex flex-col overflow-hidden rounded-md bg-[#faf7ef] shadow-md">
        <div className="relative bg-[#B8202A] pb-2 pt-4 text-center text-[12px] font-semibold uppercase tracking-[0.28em] text-white sm:text-[13px]">
          <span aria-hidden className="absolute left-5 top-1.5 size-2 rounded-full bg-[#faf7ef] shadow-[inset_0_1px_2px_rgb(0_0_0/0.4)]" />
          <span aria-hidden className="absolute right-5 top-1.5 size-2 rounded-full bg-[#faf7ef] shadow-[inset_0_1px_2px_rgb(0_0_0/0.4)]" />
          {p && now ? `${fmtIst(now, { month: "long" })} ${p.year}` : " "}
        </div>
        <div className="flex flex-1 flex-col items-center justify-center px-3">
          <div className="font-serif text-[76px] font-bold leading-none text-[#1F2A44] sm:text-[92px]" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
            {p ? p.day : " "}
          </div>
          <div className="mt-1 font-serif text-[17px] font-bold text-[#B8202A] sm:text-[19px]" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
            {now ? fmtIst(now, { weekday: "long" }) : " "}
          </div>
        </div>
        <div className="mx-4 border-t border-dashed border-[#c9c2ae]" />
        <div className="py-2 text-center text-[11px] text-[#7b7868]">{p ? `Yılın ${doy}. günü` : " "}</div>
      </div>
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { cn } from "@/components/ui/cn";
import { RoutinesTab } from "./routines-tab";
import { RemindersTab } from "./reminders-tab";

export function TasksView() {
  const sp = useSearchParams();
  const [tab, setTab] = useState<"routines" | "reminders">("routines");
  useEffect(() => { if (sp.get("sekme") === "hatirlaticilar") setTab("reminders"); }, [sp]);
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-6 md:py-8">
        <h1 className="text-xl font-semibold tracking-tight text-fg">Görevler</h1>
        <div role="tablist" className="mt-4 inline-flex rounded-md border border-border bg-bg p-0.5">
          {([["routines", "Rutin görevler"], ["reminders", "Hatırlatıcılar"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)}
              className={cn("h-9 rounded-sm px-4 text-[13px] font-medium transition-colors", tab === k ? "bg-surface-2 text-fg" : "text-muted hover:text-fg")}>{l}</button>
          ))}
        </div>
        <div className="mt-4">{tab === "routines" ? <RoutinesTab /> : <RemindersTab />}</div>
      </div>
    </div>
  );
}

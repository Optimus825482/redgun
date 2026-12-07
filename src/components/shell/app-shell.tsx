"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Menu, SquarePen, X } from "lucide-react";
import { Wordmark } from "@/components/ui/logo";
import { Sidebar } from "./sidebar";
import { AppFooter } from "./app-footer";
import { DefaultPasswordBanner } from "./default-password-banner";
import { AlarmWatcher } from "@/components/reminders/alarm-watcher";
import { EVENTS, emit } from "./app-context";

export function AppShell({ passwordIsDefault, children }: { passwordIsDefault: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg">
      <AlarmWatcher />
      {passwordIsDefault && <DefaultPasswordBanner />}
      <div className="flex min-h-0 flex-1">
        {/* Masaüstü kenar çubuğu */}
        <aside className="hidden w-[272px] shrink-0 border-r border-border bg-surface md:block">
          <Sidebar />
        </aside>

        {/* Mobil çekmece */}
        {open && (
          <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menü">
            <div className="absolute inset-0 bg-black/50 animate-fade-in" onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 left-0 w-[86%] max-w-[320px] border-r border-border bg-surface pt-safe shadow-lg animate-slide-in-left">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="absolute right-2 top-2 z-10 inline-flex size-10 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-fg"
                aria-label="Menüyü kapat"
              >
                <X className="size-5" />
              </button>
              <Sidebar onNavigate={() => setOpen(false)} />
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobil üst bar */}
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-surface/90 px-2 pt-safe backdrop-blur md:hidden">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex size-11 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-fg"
              aria-label="Menüyü aç"
            >
              <Menu className="size-5" />
            </button>
            <Wordmark />
            <button
              type="button"
              onClick={() => { if (pathname !== "/") router.push("/"); emit(EVENTS.newChat); }}
              className="inline-flex size-11 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-fg"
              aria-label="Yeni sohbet"
            >
              <SquarePen className="size-5" />
            </button>
          </header>
          <main className="relative min-h-0 flex-1">{children}</main>
          <AppFooter className="hidden h-9 shrink-0 border-t border-border bg-surface/60 md:flex" />
        </div>
      </div>
    </div>
  );
}

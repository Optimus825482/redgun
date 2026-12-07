"use client";
import { SidebarDigitalClock, SidebarLeafCalendar } from "@/components/home/sidebar-clock";
import { AppFooter } from "./app-footer";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Archive, ArchiveRestore, BookOpen, ClipboardList, ListChecks, LogOut, MessageSquare, Pin, PinOff, Plus, Search, Settings } from "lucide-react";
import { toast } from "sonner";
import type { ConversationListItem } from "@/lib/ai/contracts";
import { Wordmark } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { InstallButton } from "@/components/pwa/install-button";
import { EVENTS, emit } from "./app-context";

const rowBtn = "inline-flex size-7 items-center justify-center rounded-sm text-subtle hover:bg-surface-2 hover:text-fg";

const NAV = [
  { href: "/gorevler", label: "Görevler", icon: ListChecks },
  { href: "/arizalar", label: "Arıza Kayıtları", icon: ClipboardList },
  { href: "/bilgi-tabani", label: "Bilgi Tabanı", icon: BookOpen },
  { href: "/ayarlar", label: "Ayarlar", icon: Settings },
];

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const [items, setItems] = useState<ConversationListItem[] | null>(null);
  const [q, setQ] = useState("");
  const [view, setView] = useState<"active" | "archive">("active");

  const load = useCallback(async () => {
    try {
      const res = await fetch(view === "archive" ? "/api/conversations?arsiv=1" : "/api/conversations", { cache: "no-store" });
      setItems(res.ok ? ((await res.json()) as ConversationListItem[]) : []);
    } catch {
      setItems([]);
    }
  }, [view]);

  useEffect(() => {
    load();
    window.addEventListener(EVENTS.conversationsChanged, load);
    return () => window.removeEventListener(EVENTS.conversationsChanged, load);
  }, [load]);

  const list = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase("tr");
    const filtered = (items ?? []).filter((c) => !needle || c.title.toLocaleLowerCase("tr").includes(needle));
    return {
      pinned: filtered.filter((c) => c.pinned),
      recent: filtered.filter((c) => !c.pinned),
    };
  }, [items, q]);

  async function togglePin(c: ConversationListItem) {
    setItems((prev) => prev?.map((x) => (x.id === c.id ? { ...x, pinned: !c.pinned } : x)) ?? null);
    const res = await fetch(`/api/conversations/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinned: !c.pinned }),
    }).catch(() => null);
    if (!res?.ok) {
      toast.error("Sabitleme güncellenemedi");
      load();
    }
  }

  async function setArchived(c: ConversationListItem, archived: boolean) {
    setItems((prev) => prev?.filter((x) => x.id !== c.id) ?? null);
    const res = await fetch(`/api/conversations/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived }),
    }).catch(() => null);
    if (!res?.ok) {
      toast.error(archived ? "Arşivlenemedi" : "Arşivden çıkarılamadı");
      load();
      return;
    }
    toast.success(archived ? "Sohbet arşivlendi" : "Sohbet arşivden çıkarıldı", archived ? { action: { label: "Geri al", onClick: () => setArchived(c, false) } } : undefined);
    if (!archived) setView("active");
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    router.replace("/giris");
    router.refresh();
  }

  function newChat() {
    onNavigate?.();
    if (pathname !== "/") router.push("/");
    emit(EVENTS.newChat);
  }

  const Row = ({ c }: { c: ConversationListItem }) => {
    const active = pathname === `/sohbet/${c.id}`;
    return (
      <li className="group relative">
        <Link
          href={`/sohbet/${c.id}`}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex h-9 items-center gap-2 rounded-md pl-2.5 pr-16 text-[13px] transition-colors duration-150",
            active ? "bg-surface-2 text-fg" : "text-muted hover:bg-surface-2/70 hover:text-fg",
          )}
        >
          {active && <span aria-hidden className="absolute left-0 top-2 h-5 w-0.5 rounded-full bg-accent" />}
          <span className="truncate">{c.title || "Yeni sohbet"}</span>
        </Link>
        <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          {c.archived ? (
            <button type="button" onClick={() => setArchived(c, false)} className={rowBtn} aria-label="Arşivden çıkar" title="Arşivden çıkar">
              <ArchiveRestore className="size-3.5" />
            </button>
          ) : (
            <>
              <button type="button" onClick={() => togglePin(c)} className={rowBtn} aria-label={c.pinned ? "Sabitlemeyi kaldır" : "Sabitle"} title={c.pinned ? "Sabitlemeyi kaldır" : "Sabitle"}>
                {c.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
              </button>
              <button type="button" onClick={() => setArchived(c, true)} className={rowBtn} aria-label="Arşivle" title="Arşivle">
                <Archive className="size-3.5" />
              </button>
            </>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between px-4">
        <Link href="/" onClick={newChat} aria-label="REDGUN ana sayfa"><Wordmark /></Link>
      </div>

      <div className="space-y-2 px-3">
        <SidebarDigitalClock />
        <Button variant="primary" className="w-full justify-start" onClick={newChat}>
          <Plus /> Yeni sohbet
        </Button>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Sohbetlerde ara"
            aria-label="Sohbetlerde ara"
            className="h-9 w-full rounded-md border border-border bg-bg pl-8 pr-2 text-[13px] text-fg placeholder:text-subtle transition-colors duration-150 hover:border-border-strong focus:border-border-strong focus:outline-none"
          />
        </div>
        <div role="tablist" aria-label="Sohbet görünümü" className="grid grid-cols-2 rounded-md border border-border bg-bg p-0.5">
          {([["active", "Sohbetler", MessageSquare], ["archive", "Arşiv", Archive]] as const).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={view === k}
              onClick={() => { if (view !== k) { setItems(null); setView(k); } }}
              className={cn(
                "inline-flex h-7 items-center justify-center gap-1.5 rounded-sm text-[12px] font-medium transition-colors duration-150",
                view === k ? "bg-surface-2 text-fg" : "text-subtle hover:text-fg",
              )}
            >
              <Icon className="size-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      <nav aria-label="Sohbetler" className="mt-3 min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {items === null ? (
          <ul className="space-y-1.5 px-1 pt-2" aria-hidden>
            {[70, 55, 80, 45, 62].map((w, i) => (
              <li key={i} className="h-4 animate-pulse rounded bg-surface-2" style={{ width: `${w}%` }} />
            ))}
          </ul>
        ) : list.pinned.length + list.recent.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-xs text-subtle">
            <MessageSquare className="size-5" />
            {q ? "Eşleşen sohbet yok" : view === "archive" ? "Arşivde sohbet yok" : "Henüz sohbet yok"}
          </div>
        ) : (
          <>
            {list.pinned.length > 0 && (
              <>
                <p className="px-2.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-subtle">Sabitlenenler</p>
                <ul className="space-y-0.5">{list.pinned.map((c) => <Row key={c.id} c={c} />)}</ul>
              </>
            )}
            {list.recent.length > 0 && (
              <>
                <p className="px-2.5 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wider text-subtle">{view === "archive" ? "Arşivlenen sohbetler" : "Son sohbetler"}</p>
                <ul className="space-y-0.5">{list.recent.map((c) => <Row key={c.id} c={c} />)}</ul>
              </>
            )}
          </>
        )}
      </nav>

      <div className="shrink-0"><SidebarLeafCalendar /></div>

      <div className="border-t border-border px-3 py-3 pb-safe">
        <ul className="space-y-0.5">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(href + "/");
            return (
              <li key={href}>
                <Link
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-10 items-center gap-3 rounded-md px-2.5 text-[13px] font-medium transition-colors duration-150",
                    active ? "bg-surface-2 text-fg" : "text-muted hover:bg-surface-2/70 hover:text-fg",
                  )}
                >
                  <Icon className={cn("size-4", active && "text-accent-text")} />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
        <InstallButton />
        <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
          <button
            type="button"
            onClick={logout}
            className="flex h-10 items-center gap-3 rounded-md px-2.5 text-[13px] font-medium text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg"
          >
            <LogOut className="size-4" /> Çıkış yap
          </button>
          <ThemeToggle />
        </div>
        <AppFooter className="mt-2 border-t border-border pt-3 md:hidden" />
      </div>
    </div>
  );
}

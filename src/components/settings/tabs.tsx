"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";

export const TABS = [
  { href: "asistan", label: "Asistan" },
  { href: "saglayicilar", label: "LLM Sağlayıcıları" },
  { href: "roller", label: "Model Rolleri" },
  { href: "embedding", label: "Embedding" },
  { href: "web-arama", label: "Web Arama" },
  { href: "ses", label: "Ses" },
  { href: "karmed", label: "Karmed" },
  { href: "hafiza", label: "Hafıza" },
  { href: "guvenlik", label: "Güvenlik" },
];

export function SettingsTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Ayarlar" className="-mx-4 overflow-x-auto border-b border-border px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <ul className="flex min-w-max gap-1">
        {TABS.map((t) => {
          const href = `/ayarlar/${t.href}`;
          const active = pathname === href;
          return (
            <li key={t.href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-11 items-center px-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-150",
                  active ? "text-fg" : "text-muted hover:text-fg",
                )}
              >
                {t.label}
                {active && <span aria-hidden className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

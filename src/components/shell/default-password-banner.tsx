"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert, X } from "lucide-react";

const KEY = "redgun:pw-banner-dismissed";

export function DefaultPasswordBanner() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try { setVisible(localStorage.getItem(KEY) !== "1"); } catch { setVisible(true); }
  }, []);
  if (!visible) return null;
  return (
    <div role="status" className="flex items-center gap-3 border-b border-warning/25 bg-warning-soft px-4 py-2 text-[13px] text-fg animate-fade-in">
      <ShieldAlert className="size-4 shrink-0 text-warning" />
      <p className="min-w-0 flex-1 leading-5">
        Varsayılan şifreyi kullanıyorsun.{" "}
        <Link href="/ayarlar/guvenlik" className="font-medium underline underline-offset-2 hover:text-accent-text">
          Ayarlar → Güvenlik
        </Link>
        ’ten değiştirmeni öneririm.
      </p>
      <button
        type="button"
        onClick={() => { try { localStorage.setItem(KEY, "1"); } catch {} setVisible(false); }}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-fg"
        aria-label="Uyarıyı kapat"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

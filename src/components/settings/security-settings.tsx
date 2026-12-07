"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { changePassword, logoutAllDevices } from "@/lib/settings/actions";
import { Card, Field, Notice, inputCls, useAction } from "./ui";

const BACKUP_CMD = "docker compose exec db pg_dump -U redgun redgun | gzip > redgun-yedek-$(date +%F).sql.gz";

export function SecuritySettings({ isDefault }: { isDefault: boolean }) {
  const { run, busy } = useAction();
  const router = useRouter();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");

  return (
    <>
      {isDefault && <Notice tone="warning">Hâlâ varsayılan şifreyi kullanıyorsunuz. Uygulama internete açık olduğundan şifrenizi hemen değiştirin.</Notice>}
      <Card title="Şifre değiştir" desc="Yeni şifre en az 8 karakter olmalı, harf ve rakam içermelidir. Değişince diğer cihazlardaki oturumlar kapanır.">
        <form className="grid gap-4 sm:grid-cols-3" onSubmit={async (e) => {
          e.preventDefault();
          const r = await run(() => changePassword({ current: cur, next, again }), "Şifre değiştirildi");
          if (r?.ok) { setCur(""); setNext(""); setAgain(""); router.refresh(); }
        }}>
          <Field label="Mevcut şifre"><input className={inputCls} type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
          <Field label="Yeni şifre"><input className={inputCls} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
          <Field label="Yeni şifre (tekrar)"><input className={inputCls} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
          <div className="flex justify-end sm:col-span-3"><Button type="submit" variant="primary" disabled={busy || !cur || !next || !again}><KeyRound /> Şifreyi değiştir</Button></div>
        </form>
      </Card>

      <Card title="Oturumlar" desc="Bu cihaz dahil tüm cihazlardaki oturumları kapatır; yeniden giriş yapmanız gerekir.">
        <Button variant="danger" disabled={busy} onClick={async () => {
          if (!confirm("Tüm cihazlardan çıkış yapılsın mı?")) return;
          const r = await run(() => logoutAllDevices(), undefined, false);
          if (r?.ok) { toast.success("Tüm cihazlardan çıkış yapıldı"); router.replace("/giris"); router.refresh(); }
        }}><LogOut /> Tüm cihazlardan çıkış yap</Button>
      </Card>

      <Card title="Veritabanı yedeği" desc="Sunucuda, proje klasöründe şu komutu çalıştırarak PostgreSQL yedeği alabilirsiniz (kullanıcı/veritabanı adlarını kendi ortamınıza göre uyarlayın).">
        <div className="flex items-start justify-between gap-2 rounded-md border border-border bg-code-bg p-3">
          <code className="min-w-0 flex-1 break-all font-mono text-[12.5px] leading-relaxed text-fg">{BACKUP_CMD}</code>
          <CopyButton text={BACKUP_CMD} />
        </div>
      </Card>
    </>
  );
}

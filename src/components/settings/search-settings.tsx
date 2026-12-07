"use client";
import { useState } from "react";
import { Loader2, Plug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveSearch, testSearch } from "@/lib/settings/actions-ai";
import { Card, Field, Notice, Toggle, inputCls, selectCls, useAction } from "./ui";

export function SearchSettings({ initial }: { initial: { kind: string; active: boolean; keyMasked: string } | null }) {
  const { run, busy } = useAction();
  const [kind, setKind] = useState(initial?.kind ?? "tavily");
  const [apiKey, setApiKey] = useState("");
  const [active, setActive] = useState(initial?.active ?? true);
  const [testing, setTesting] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <Card title="Web arama" desc="Asistanın güncel bilgi ve hata kodu araştırması için kullandığı arama servisi.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tür"><select className={selectCls} value={kind} onChange={(e) => setKind(e.target.value)}><option value="tavily">Tavily</option><option value="brave">Brave Search</option></select></Field>
        <Field label="API anahtarı" hint={initial ? `Kayıtlı: ${initial.keyMasked} — değiştirmek istemiyorsanız boş bırakın.` : undefined}>
          <input className={inputCls} type="password" autoComplete="new-password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={initial ? "••••••••" : kind === "tavily" ? "tvly-…" : "BSA…"} />
        </Field>
      </div>
      <div className="mt-4"><Toggle checked={active} onChange={setActive} label="Web arama etkin" /></div>
      {res && <div className="mt-3"><Notice tone={res.ok ? "success" : "danger"}>{res.text}</Notice></div>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button disabled={testing} onClick={async () => {
          setTesting(true); setRes(null);
          const r = await run(() => testSearch({ kind, apiKey }), undefined, false);
          if (r) setRes(r.ok ? { ok: true, text: `Bağlantı başarılı: ${r.count} sonuç · ${r.ms} ms` } : { ok: false, text: r.error });
          setTesting(false);
        }}>{testing ? <Loader2 className="animate-spin" /> : <Plug />} Test et</Button>
        <Button variant="primary" disabled={busy} onClick={async () => { const r = await run(() => saveSearch({ kind, apiKey, active }), "Web arama ayarı kaydedildi"); if (r?.ok) setApiKey(""); }}>Kaydet</Button>
      </div>
    </Card>
  );
}

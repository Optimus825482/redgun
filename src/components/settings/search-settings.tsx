"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, FileText, Loader2, Pencil, Plug, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { deleteSearchProvider, reorderSearchProviders, saveSearchProvider, testFetch, testSearch } from "@/lib/settings/actions-ai";
import { SEARCH_KINDS, SEARCH_PROVIDERS, type SearchKind, type SearchProviderItem } from "@/lib/web/providers";
import { Card, Field, Notice, Toggle, inputCls, selectCls, useAction } from "./ui";

type Draft = { id?: number; kind: SearchKind; apiKey: string; baseUrl: string; active: boolean; keyMasked?: string | null };
const EMPTY: Draft = { kind: "duckduckgo", apiKey: "", baseUrl: "", active: true };

function ProviderForm({ initial, onDone }: { initial: Draft; onDone: () => void }) {
  const { run, busy } = useAction();
  const [d, setD] = useState<Draft>(initial);
  const [testing, setTesting] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const meta = SEARCH_PROVIDERS[d.kind];
  const keepKey = !!d.id && d.kind === initial.kind && !!initial.keyMasked;
  return (
    <div className="rounded-md border border-border bg-bg/40 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Sağlayıcı" hint={<>{meta.free}{meta.signup && <> · <a className="inline-flex items-center gap-0.5 underline" href={meta.signup} target="_blank" rel="noopener noreferrer">Kayıt / belge <ExternalLink className="size-3" /></a></>}</>}>
          <select className={selectCls} value={d.kind} onChange={(e) => { setD({ ...d, kind: e.target.value as SearchKind, apiKey: "" }); setRes(null); }}>
            {SEARCH_KINDS.map((k) => <option key={k} value={k}>{SEARCH_PROVIDERS[k].label}{SEARCH_PROVIDERS[k].needsKey ? "" : " — anahtarsız"}</option>)}
          </select>
        </Field>
        {meta.needsUrl && (
          <Field label="SearXNG adresi" hint="Örnek: https://searx.ornek.com — settings.yml içinde json biçimi açık olmalı.">
            <input className={inputCls} value={d.baseUrl} onChange={(e) => setD({ ...d, baseUrl: e.target.value })} placeholder="https://…" />
          </Field>
        )}
        {(meta.needsKey || meta.needsUrl) && (
          <Field label={meta.needsKey ? "API anahtarı" : "Erişim anahtarı (isteğe bağlı)"} hint={keepKey ? `Kayıtlı: ${initial.keyMasked} — değiştirmek istemiyorsanız boş bırakın.` : undefined}>
            <input className={inputCls} type="password" autoComplete="new-password" value={d.apiKey} onChange={(e) => setD({ ...d, apiKey: e.target.value })} placeholder={keepKey ? "••••••••" : meta.keyPlaceholder ?? ""} />
          </Field>
        )}
      </div>
      <div className="mt-4"><Toggle checked={d.active} onChange={(v) => setD({ ...d, active: v })} label="Etkin" /></div>
      {res && <div className="mt-3"><Notice tone={res.ok ? "success" : "danger"}>{res.text}</Notice></div>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>Vazgeç</Button>
        <Button disabled={testing} onClick={async () => {
          setTesting(true); setRes(null);
          const r = await run(() => testSearch({ id: d.id, kind: d.kind, apiKey: d.apiKey, baseUrl: d.baseUrl }), undefined, false);
          if (r) setRes(r.ok ? { ok: true, text: `Bağlantı başarılı: ${r.count} sonuç · ${r.ms} ms${r.sample ? ` · ilk sonuç: ${r.sample}` : ""}` } : { ok: false, text: r.error });
          setTesting(false);
        }}>{testing ? <Loader2 className="animate-spin" /> : <Plug />} Test et</Button>
        <Button variant="primary" disabled={busy} onClick={async () => {
          const r = await run(() => saveSearchProvider({ id: d.id, kind: d.kind, apiKey: d.apiKey || undefined, baseUrl: d.baseUrl || undefined, active: d.active }), d.id ? "Sağlayıcı güncellendi" : "Sağlayıcı eklendi");
          if (r?.ok) onDone();
        }}>{d.id ? "Kaydet" : "Ekle"}</Button>
      </div>
    </div>
  );
}

function FetchTest() {
  const { run } = useAction();
  const [url, setUrl] = useState("https://docs.oracle.com/en/database/oracle/oracle-database/19/errmg/ORA-12541.html");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <Card title="Sayfa okuma (web_fetch)" desc="Asistan arama sonuçlarındaki ya da senin verdiğin bir adresi açıp okunabilir metne çevirir (HTML, PDF, düz metin). Ücretsizdir; okunamayan sayfalarda Jina Reader yedeği kullanılır. İç ağ adresleri güvenlik için engellenir.">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className={inputCls} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" aria-label="Test adresi" />
        <Button className="shrink-0" disabled={busy || !url.trim()} onClick={async () => {
          setBusy(true); setRes(null);
          const r = await run(() => testFetch(url), undefined, false);
          if (r) setRes(r.ok ? { ok: true, text: `Okundu: “${r.title || "başlıksız"}” · ${r.chars.toLocaleString("tr-TR")} karakter · ${r.via === "jina" ? "Jina Reader" : "doğrudan"} · ${r.ms} ms` } : { ok: false, text: r.error });
          setBusy(false);
        }}>{busy ? <Loader2 className="animate-spin" /> : <FileText />} Okumayı dene</Button>
      </div>
      {res && <div className="mt-3"><Notice tone={res.ok ? "success" : "danger"}>{res.text}</Notice></div>}
    </Card>
  );
}

export function SearchSettings({ providers }: { providers: SearchProviderItem[] }) {
  const { run, busy } = useAction();
  const [editing, setEditing] = useState<Draft | null>(null);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  const move = (i: number, dir: -1 | 1) => {
    const ids = providers.map((p) => p.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    run(() => reorderSearchProviders(ids));
  };
  return (
    <div className="space-y-4">
      <Card
        title="Web arama sağlayıcıları"
        desc="Asistan etkin sağlayıcıları yukarıdan aşağı sırayla dener. Hiçbiri tanımlı değilse ya da hepsi başarısız olursa anahtarsız DuckDuckGo devreye girer; yani web arama her zaman çalışır."
        actions={!editing && <Button size="sm" variant="primary" onClick={() => setEditing({ ...EMPTY, kind: providers.length ? "tavily" : "duckduckgo" })}><Plus /> Sağlayıcı ekle</Button>}
      >
        {providers.length === 0 && !editing && (
          <Notice>Henüz sağlayıcı eklenmedi; aramalar ücretsiz DuckDuckGo ile yapılıyor. Daha güvenilir sonuç için ücretsiz kotası olan Tavily, Brave, Exa, Serper veya Jina anahtarı ekleyebilirsin.</Notice>
        )}
        {providers.length > 0 && (
          <ul className="divide-y divide-border rounded-md border border-border">
            {providers.map((p, i) => {
              const meta = SEARCH_PROVIDERS[p.kind];
              return (
                <li key={p.id} className={cn("flex flex-wrap items-center gap-3 px-3 py-2.5", !p.active && "opacity-60")}>
                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] font-semibold text-muted">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-fg">
                      {meta?.label ?? p.kind}
                      {!p.active && <span className="rounded-sm bg-surface-2 px-1.5 text-[11px] font-normal text-subtle">kapalı</span>}
                    </div>
                    <div className="truncate text-[12px] text-subtle">{p.baseUrl ?? (p.keyMasked ? `Anahtar: ${p.keyMasked}` : "Anahtarsız")} · {meta?.free}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button size="icon" variant="ghost" className="size-8" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label="Yukarı taşı"><ArrowUp /></Button>
                    <Button size="icon" variant="ghost" className="size-8" disabled={busy || i === providers.length - 1} onClick={() => move(i, 1)} aria-label="Aşağı taşı"><ArrowDown /></Button>
                    <Button size="icon" variant="ghost" className="size-8" onClick={() => setEditing({ id: p.id, kind: p.kind, apiKey: "", baseUrl: p.baseUrl ?? "", active: p.active, keyMasked: p.keyMasked })} aria-label="Düzenle"><Pencil /></Button>
                    {confirmDel === p.id ? (
                      <Button size="sm" variant="danger" disabled={busy} onClick={async () => { await run(() => deleteSearchProvider(p.id), "Sağlayıcı silindi"); setConfirmDel(null); }}>Silinsin mi?</Button>
                    ) : (
                      <Button size="icon" variant="ghost" className="size-8" onClick={() => setConfirmDel(p.id)} aria-label="Sil"><Trash2 /></Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {editing && <div className="mt-4"><ProviderForm key={editing.id ?? "new"} initial={editing} onDone={() => setEditing(null)} /></div>}
      </Card>
      <FetchTest />
    </div>
  );
}

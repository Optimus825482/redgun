"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Plus, Power, Trash2, XCircle, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { activateEmbModel, addEmbModel, deleteEmbModel, embeddingProgress, saveEmbProvider, testEmbModel } from "@/lib/settings/actions-ai";
import { Card, Field, Notice, fmtDate, inputCls, selectCls, useAction } from "./ui";

export type EmbModelDto = { id: number; modelName: string; dimensions: number; kind: string; active: boolean; lastTestAt: string | null; lastTestOk: boolean | null; lastTestMessage: string | null };
const SUGGEST = ["voyage-4-large", "voyage-4", "voyage-4-lite", "voyage-code-4", "rerank-2.5", "rerank-2.5-lite"];

export function EmbeddingSettings({ provider, models, pending: initPending }: { provider: { kind: string; baseUrl: string; keyMasked: string } | null; models: EmbModelDto[]; pending: number }) {
  const { run, busy } = useAction();
  const [kind, setKind] = useState(provider?.kind ?? "voyage");
  const [baseUrl, setBaseUrl] = useState(provider?.baseUrl ?? "https://api.voyageai.com/v1");
  const [apiKey, setApiKey] = useState("");
  const [name, setName] = useState("");
  const [dims, setDims] = useState(1024);
  const [mKind, setMKind] = useState("embed");
  const [pending, setPending] = useState(initPending);
  const [watch, setWatch] = useState(initPending > 0);
  const [testingId, setTestingId] = useState<number | null>(null);

  useEffect(() => {
    if (!watch) return;
    const t = setInterval(async () => {
      const r = await embeddingProgress().catch(() => null);
      if (r?.ok) { setPending(r.pending); if (r.pending === 0) setWatch(false); }
    }, 3000);
    return () => clearInterval(t);
  }, [watch]);

  return (
    <>
      <Card title="Sağlayıcı" desc="Embedding ve yeniden sıralama (rerank) için kullanılan servis.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tür">
            <select className={selectCls} value={kind} onChange={(e) => { setKind(e.target.value); if (e.target.value === "voyage") setBaseUrl("https://api.voyageai.com/v1"); }}>
              <option value="voyage">Voyage AI</option><option value="openai">OpenAI uyumlu</option>
            </select>
          </Field>
          <Field label="Base URL"><input className={inputCls} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} autoCapitalize="off" /></Field>
          <Field label="API anahtarı" className="sm:col-span-2" hint={provider ? `Kayıtlı: ${provider.keyMasked} — değiştirmek istemiyorsanız boş bırakın.` : undefined}>
            <input className={inputCls} type="password" autoComplete="new-password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={provider ? "••••••••" : "pa-…"} />
          </Field>
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="primary" disabled={busy || !baseUrl} onClick={async () => { const r = await run(() => saveEmbProvider({ kind, baseUrl, apiKey }), "Sağlayıcı kaydedildi"); if (r?.ok) setApiKey(""); }}>Kaydet</Button>
        </div>
      </Card>

      <Card title="Modeller" desc="Yalnızca bir embedding modeli aktif olabilir. Rerank modelleri aktif yapılmaz.">
        {pending > 0 && (
          <div className="mb-3"><Notice tone="info"><Loader2 className="mr-1.5 inline size-3.5 animate-spin" />Arka planda vektörleme sürüyor: <b>{pending.toLocaleString("tr-TR")}</b> kayıt bekliyor.</Notice></div>
        )}
        <ul className="divide-y divide-border">
          {models.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="font-mono text-[13px] font-medium text-fg">{m.modelName}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <Badge>{m.kind === "rerank" ? "Rerank" : `${m.dimensions} boyut`}</Badge>
                  {m.active && <Badge tone="success">Aktif</Badge>}
                  {m.lastTestAt && <Badge tone={m.lastTestOk ? "success" : "danger"} title={m.lastTestMessage ?? undefined}>{m.lastTestOk ? <CheckCircle2 /> : <XCircle />} {fmtDate(m.lastTestAt)}</Badge>}
                </div>
                {m.lastTestMessage && !m.lastTestOk && <p className="mt-1 text-[12px] text-danger">{m.lastTestMessage}</p>}
              </div>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="outline" disabled={testingId === m.id} onClick={async () => { setTestingId(m.id); await run(() => testEmbModel(m.id), "Model testi başarılı"); setTestingId(null); }}>
                  {testingId === m.id ? <Loader2 className="animate-spin" /> : <Zap />} Test et
                </Button>
                {m.kind === "embed" && !m.active && (
                  <Button size="sm" variant="primary" disabled={busy} onClick={async () => {
                    const hasActive = models.some((x) => x.active);
                    if (hasActive && !confirm("Tüm hafıza ve bilgi tabanı arka planda yeniden vektörlenecek; bu sırada eski vektörler kullanılmaya devam eder. Devam edilsin mi?")) return;
                    const r = await run(() => activateEmbModel(m.id), "Model aktif yapıldı, yeniden vektörleme başlatıldı");
                    if (r?.ok) { setPending(r.pending); setWatch(r.pending > 0); }
                  }}><Power /> Aktif yap</Button>
                )}
                <Button size="icon-sm" variant="ghost" aria-label="Sil" disabled={busy || m.active} title={m.active ? "Aktif model silinemez" : undefined} onClick={() => confirm(`"${m.modelName}" silinsin mi? Bu modele ait vektörler de silinir.`) && run(() => deleteEmbModel(m.id), "Model silindi")}><Trash2 /></Button>
              </div>
            </li>
          ))}
          {models.length === 0 && <li className="py-4 text-[13px] text-subtle">Henüz model yok.</li>}
        </ul>

        <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-[1.5fr_1fr_1fr_auto] sm:items-end">
          <Field label="Model adı">
            <input className={inputCls} list="emb-suggest" value={name} onChange={(e) => setName(e.target.value)} placeholder="voyage-4-large" autoCapitalize="off" />
            <datalist id="emb-suggest">{SUGGEST.map((s) => <option key={s} value={s} />)}</datalist>
          </Field>
          <Field label="Boyut">
            <select className={selectCls} value={dims} onChange={(e) => setDims(Number(e.target.value))}>{[256, 512, 1024, 2048].map((d) => <option key={d}>{d}</option>)}</select>
          </Field>
          <Field label="Tür">
            <select className={selectCls} value={mKind} onChange={(e) => setMKind(e.target.value)}><option value="embed">Embedding</option><option value="rerank">Rerank</option></select>
          </Field>
          <Button variant="primary" disabled={busy || !name.trim()} onClick={async () => { const r = await run(() => addEmbModel({ modelName: name, dimensions: dims, kind: mKind }), "Model eklendi"); if (r?.ok) setName(""); }}><Plus /> Ekle</Button>
        </div>
      </Card>
    </>
  );
}

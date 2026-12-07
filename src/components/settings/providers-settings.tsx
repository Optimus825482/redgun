"use client";
import { useState } from "react";
import { CheckCircle2, Loader2, Pencil, Plug, Plus, Trash2, XCircle, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { deleteModel, deleteProvider, saveModel, saveProvider, testModel, testProvider } from "@/lib/settings/actions-ai";
import { Card, Field, Notice, Toggle, fmtDate, inputCls, selectCls, useAction } from "./ui";

export type ModelDto = {
  id: number; providerId: number; modelName: string; label: string | null;
  capabilities: { vision?: boolean; tools?: boolean; stt?: boolean }; contextWindow: number | null;
  lastTestAt: string | null; lastTestOk: boolean | null; lastTestMessage: string | null;
};
export type ProviderDto = { id: number; name: string; kind: string; baseUrl: string; keyMasked: string; enabled: boolean; models: ModelDto[] };

const KIND = { openai: "OpenAI uyumlu", anthropic: "Anthropic uyumlu" } as const;
const PLACEHOLDER_URL = { openai: "https://api.openai.com/v1", anthropic: "https://api.anthropic.com/v1" } as const;

export function ProvidersSettings({ providers }: { providers: ProviderDto[] }) {
  const [editing, setEditing] = useState<ProviderDto | "new" | null>(null);
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] text-muted">Dil modeli sağlayıcıları ve altındaki modeller. API anahtarları şifreli saklanır.</p>
        <Button variant="primary" size="sm" onClick={() => setEditing("new")}><Plus /> Sağlayıcı ekle</Button>
      </div>
      {editing === "new" && <ProviderForm key="new" onDone={() => setEditing(null)} />}
      {providers.length === 0 && editing !== "new" && <Card><p className="py-6 text-center text-[13px] text-subtle">Henüz sağlayıcı yok. Başlamak için &quot;Sağlayıcı ekle&quot; düğmesini kullanın.</p></Card>}
      {providers.map((p) =>
        editing !== "new" && typeof editing === "object" && editing?.id === p.id
          ? <ProviderForm key={p.id} provider={p} onDone={() => setEditing(null)} />
          : <ProviderCard key={p.id} p={p} onEdit={() => setEditing(p)} />,
      )}
    </>
  );
}

function ProviderForm({ provider, onDone }: { provider?: ProviderDto; onDone: () => void }) {
  const { run, busy } = useAction();
  const [name, setName] = useState(provider?.name ?? "");
  const [kind, setKind] = useState<"openai" | "anthropic">((provider?.kind as "openai" | "anthropic") ?? "openai");
  const [baseUrl, setBaseUrl] = useState(provider?.baseUrl ?? "");
  const [apiKey, setApiKey] = useState("");
  const [enabled, setEnabled] = useState(provider?.enabled ?? true);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function test() {
    setTesting(true); setResult(null);
    const r = await run(() => testProvider({ id: provider?.id, kind, baseUrl, apiKey }), undefined, false);
    if (r) setResult(r.ok ? { ok: true, text: `${r.message} · ${r.ms} ms` } : { ok: false, text: r.error });
    setTesting(false);
  }

  return (
    <Card title={provider ? "Sağlayıcıyı düzenle" : "Yeni sağlayıcı"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ad"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Örn. OpenRouter" /></Field>
        <Field label="Tür">
          <select className={selectCls} value={kind} onChange={(e) => setKind(e.target.value as "openai" | "anthropic")}>
            {Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Base URL" className="sm:col-span-2"><input className={inputCls} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={PLACEHOLDER_URL[kind]} inputMode="url" autoCapitalize="off" /></Field>
        <Field label="API anahtarı" hint={provider ? `Kayıtlı: ${provider.keyMasked} — değiştirmek istemiyorsanız boş bırakın.` : undefined} className="sm:col-span-2">
          <input className={inputCls} type="password" autoComplete="new-password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={provider ? "••••••••" : "sk-…"} />
        </Field>
      </div>
      <div className="mt-4"><Toggle checked={enabled} onChange={setEnabled} label="Etkin" /></div>
      {result && <div className="mt-3"><Notice tone={result.ok ? "success" : "danger"}>{result.text}</Notice></div>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>Vazgeç</Button>
        <Button disabled={testing || !baseUrl} onClick={test}>{testing ? <Loader2 className="animate-spin" /> : <Plug />} Bağlantıyı test et</Button>
        <Button variant="primary" disabled={busy || !name.trim() || !baseUrl} onClick={async () => { const r = await run(() => saveProvider({ id: provider?.id, name, kind, baseUrl, apiKey, enabled }), "Sağlayıcı kaydedildi"); if (r?.ok) onDone(); }}>Kaydet</Button>
      </div>
    </Card>
  );
}

function ProviderCard({ p, onEdit }: { p: ProviderDto; onEdit: () => void }) {
  const { run, busy } = useAction();
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [suggest, setSuggest] = useState<string[]>([]);
  const [adding, setAdding] = useState<ModelDto | "new" | null>(null);

  async function test() {
    setTesting(true); setResult(null);
    const r = await run(() => testProvider({ id: p.id, kind: p.kind, baseUrl: p.baseUrl }), undefined, false);
    if (r) { setResult(r.ok ? { ok: true, text: `${r.message} · ${r.ms} ms` } : { ok: false, text: r.error }); if (r.ok) setSuggest(r.models); }
    setTesting(false);
  }

  return (
    <Card
      title={p.name}
      desc={<span className="break-all">{KIND[p.kind as keyof typeof KIND] ?? p.kind} · {p.baseUrl} · {p.keyMasked}</span>}
      actions={
        <div className="flex items-center gap-1">
          <Badge tone={p.enabled ? "success" : "neutral"}>{p.enabled ? "Etkin" : "Pasif"}</Badge>
          <Button size="icon-sm" variant="ghost" aria-label="Düzenle" onClick={onEdit}><Pencil /></Button>
          <Button size="icon-sm" variant="ghost" aria-label="Sil" disabled={busy} onClick={() => confirm(`"${p.name}" sağlayıcısı ve altındaki ${p.models.length} model silinsin mi?`) && run(() => deleteProvider(p.id), "Sağlayıcı silindi")}><Trash2 /></Button>
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={testing} onClick={test}>{testing ? <Loader2 className="animate-spin" /> : <Plug />} Bağlantıyı test et</Button>
        <Button size="sm" variant="outline" onClick={() => setAdding("new")}><Plus /> Model ekle</Button>
      </div>
      {result && <div className="mt-3"><Notice tone={result.ok ? "success" : "danger"}>{result.text}</Notice></div>}

      <ul className="mt-4 divide-y divide-border border-t border-border">
        {p.models.map((m) => adding && adding !== "new" && adding.id === m.id
          ? <li key={m.id} className="py-3"><ModelForm providerId={p.id} model={m} suggest={suggest} onDone={() => setAdding(null)} /></li>
          : <ModelRow key={m.id} m={m} onEdit={() => setAdding(m)} />)}
        {p.models.length === 0 && adding !== "new" && <li className="py-4 text-[13px] text-subtle">Bu sağlayıcıda henüz model yok.</li>}
      </ul>
      {adding === "new" && <div className="border-t border-border pt-3"><ModelForm providerId={p.id} suggest={suggest} onDone={() => setAdding(null)} /></div>}
    </Card>
  );
}

function ModelRow({ m, onEdit }: { m: ModelDto; onEdit: () => void }) {
  const { run, busy } = useAction();
  const [testing, setTesting] = useState(false);
  const caps = [m.capabilities.vision && "Görsel", m.capabilities.tools && "Araç", m.capabilities.stt && "STT"].filter(Boolean) as string[];
  async function test() {
    setTesting(true);
    const r = await run(() => testModel(m.id), undefined, true);
    if (r?.ok) { const { toast } = await import("sonner"); toast.success(`Model yanıt verdi (${r.ms} ms): ${r.text.slice(0, 120)}`); }
    setTesting(false);
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="min-w-0">
        <p className="truncate text-[14px] font-medium text-fg">{m.label || m.modelName}</p>
        <p className="truncate font-mono text-[12px] text-subtle">{m.modelName}{m.contextWindow ? ` · ${m.contextWindow.toLocaleString("tr-TR")} token` : ""}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {caps.map((c) => <Badge key={c} tone="info">{c}</Badge>)}
          {m.lastTestAt && (
            <Badge tone={m.lastTestOk ? "success" : "danger"} title={m.lastTestMessage ?? undefined}>
              {m.lastTestOk ? <CheckCircle2 /> : <XCircle />} {fmtDate(m.lastTestAt)}
            </Badge>
          )}
        </div>
        {m.lastTestMessage && !m.lastTestOk && <p className="mt-1 text-[12px] text-danger">{m.lastTestMessage}</p>}
      </div>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="outline" disabled={testing || m.capabilities.stt} title={m.capabilities.stt ? "STT modelleri bu testle denenemez" : undefined} onClick={test}>
          {testing ? <Loader2 className="animate-spin" /> : <Zap />} Modeli test et
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label="Düzenle" onClick={onEdit}><Pencil /></Button>
        <Button size="icon-sm" variant="ghost" aria-label="Sil" disabled={busy} onClick={() => confirm(`"${m.label || m.modelName}" modeli silinsin mi?`) && run(() => deleteModel(m.id), "Model silindi")}><Trash2 /></Button>
      </div>
    </li>
  );
}

function ModelForm({ providerId, model, suggest, onDone }: { providerId: number; model?: ModelDto; suggest: string[]; onDone: () => void }) {
  const { run, busy } = useAction();
  const [modelName, setModelName] = useState(model?.modelName ?? "");
  const [label, setLabel] = useState(model?.label ?? "");
  const [caps, setCaps] = useState(model?.capabilities ?? {});
  const [ctx, setCtx] = useState(model?.contextWindow?.toString() ?? "");
  const listId = `models-${providerId}`;
  return (
    <div className="space-y-3 rounded-md bg-bg p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Model adı" hint={suggest.length ? `${suggest.length} öneri listede` : "Bağlantı testi sonrası öneriler görünür"}>
          <input className={inputCls} list={listId} value={modelName} onChange={(e) => setModelName(e.target.value)} placeholder="gpt-5, claude-sonnet-5…" autoCapitalize="off" />
          <datalist id={listId}>{suggest.map((s) => <option key={s} value={s} />)}</datalist>
        </Field>
        <Field label="Etiket"><input className={inputCls} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Görünen ad (isteğe bağlı)" /></Field>
        <Field label="Bağlam uzunluğu (token)"><input className={inputCls} inputMode="numeric" value={ctx} onChange={(e) => setCtx(e.target.value.replace(/\D/g, ""))} placeholder="200000" /></Field>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Toggle checked={!!caps.vision} onChange={(v) => setCaps({ ...caps, vision: v })} label="Görsel" />
        <Toggle checked={!!caps.tools} onChange={(v) => setCaps({ ...caps, tools: v })} label="Araç kullanımı" />
        <Toggle checked={!!caps.stt} onChange={(v) => setCaps({ ...caps, stt: v })} label="Ses→yazı (STT)" />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>Vazgeç</Button>
        <Button variant="primary" size="sm" disabled={busy || !modelName.trim()} onClick={async () => {
          const r = await run(() => saveModel({ id: model?.id, providerId, modelName, label, capabilities: caps, contextWindow: ctx ? Number(ctx) : null }), "Model kaydedildi");
          if (r?.ok) onDone();
        }}>Kaydet</Button>
      </div>
    </div>
  );
}

"use client";
import { useState } from "react";
import { Eye, FlaskConical, History, Loader2, Pencil, RotateCcw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/components/ui/cn";
import { Markdown } from "@/components/chat/markdown";
import { getDefaultSoul, revertSoul, saveAssistant, saveSoul, trySoul } from "@/lib/settings/actions";
import { Card, Field, Notice, fmtDate, inputCls, selectCls, useAction } from "./ui";

const MAX = 8000;
export type SoulVersion = { id: number; active: boolean; note: string | null; createdAt: string };

export function AssistantSettings({ name: initName, length: initLen, profile: initProfile, soul, versions }: { name: string; length: string; profile: string; soul: string; versions: SoulVersion[] }) {
  const { run, busy } = useAction();
  const [name, setName] = useState(initName);
  const [length, setLength] = useState(initLen);
  const [profile, setProfile] = useState(initProfile);
  const [text, setText] = useState(soul);
  const [note, setNote] = useState("");
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [question, setQuestion] = useState("Kendini kısaca tanıt");
  const [trial, setTrial] = useState<{ text: string; ms: number } | null>(null);
  const [trying, setTrying] = useState(false);
  const dirty = text !== soul;
  const over = text.length > MAX;

  async function tryIt() {
    setTrying(true); setTrial(null);
    const r = await run(() => trySoul(text, question), undefined, false);
    if (r?.ok) setTrial({ text: r.text, ms: r.ms });
    setTrying(false);
  }

  return (
    <>
      <Card title="Genel" desc="Asistanın adı, yanıtlarının ayrıntı düzeyi ve Tamer hakkında her zaman bilmesi gerekenler.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Asistan adı"><input className={inputCls} value={name} maxLength={40} placeholder="Henüz bir ad verilmedi" onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Yanıt uzunluğu">
            <select className={selectCls} value={length} onChange={(e) => setLength(e.target.value)}>
              <option value="kisa">Kısa</option><option value="normal">Normal</option><option value="detayli">Ayrıntılı</option>
            </select>
          </Field>
        </div>
        <Field className="mt-4" label="Tamer hakkında kalıcı bilgiler" hint={`Asistan bunları her sohbette bilir (ör. aile, okul, Erkan'la arkadaşlığı). Yalnızca bu sunucudaki veritabanında saklanır. ${profile.length.toLocaleString("tr-TR")} / 4.000`}>
          <textarea
            value={profile} maxLength={4000} onChange={(e) => setProfile(e.target.value)} rows={5}
            placeholder="Ör. Tamer evli ve iki çocuk babası…"
            className="w-full resize-y rounded-md border border-border bg-bg p-3 text-[13px] leading-relaxed text-fg placeholder:text-subtle transition-colors hover:border-border-strong focus:border-border-strong focus:outline-none"
          />
        </Field>
        <div className="mt-4 flex justify-end">
          <Button variant="primary" disabled={busy || (name === initName && length === initLen && profile === initProfile)} onClick={() => run(() => saveAssistant({ assistantName: name, responseLength: length, userProfile: profile }), "Asistan ayarları kaydedildi")}>
            <Save /> Kaydet
          </Button>
        </div>
      </Card>

      <Card title="SOUL — kişilik ve karakter" desc={<>Metindeki <code className="rounded bg-surface-2 px-1 font-mono text-[12px]">{"{{asistan_adi}}"}</code> yer tutucusu asistan adıyla değiştirilir.</>}>
        <div className="mb-3"><Notice tone="info">Çekirdek kurallar (salt-okunur SQL, hasta verisi gizliliği, kaynak gösterme vb.) SOUL&apos;dan bağımsızdır ve her durumda uygulanır; SOUL yalnızca üslup ve kişiliği belirler.</Notice></div>

        <div role="tablist" className="mb-2 inline-flex rounded-md border border-border bg-bg p-0.5">
          {([["edit", "Düzenle", Pencil], ["preview", "Önizleme", Eye]] as const).map(([k, l, Icon]) => (
            <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-[13px] font-medium transition-colors", tab === k ? "bg-surface-2 text-fg" : "text-muted hover:text-fg")}>
              <Icon className="size-3.5" /> {l}
            </button>
          ))}
        </div>

        {tab === "edit" ? (
          <textarea
            value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label="SOUL metni"
            className="h-[22rem] w-full resize-y rounded-md border border-border bg-code-bg p-3 font-mono text-[12.5px] leading-relaxed text-fg transition-colors hover:border-border-strong focus:border-border-strong focus:outline-none"
          />
        ) : (
          <div className="h-[22rem] overflow-y-auto rounded-md border border-border bg-bg p-4 text-[14px]">
            <Markdown text={text.replaceAll("{{asistan_adi}}", name.trim() || "Asistan")} />
          </div>
        )}

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className={cn("tabular-nums", over ? "font-medium text-danger" : "text-subtle")}>{text.length.toLocaleString("tr-TR")} / {MAX.toLocaleString("tr-TR")} karakter</span>
          <Button size="sm" variant="ghost" disabled={busy} onClick={async () => {
            const r = await run(() => getDefaultSoul(), undefined, false);
            if (r?.ok) { setText(r.content); setNote("Varsayılana dönüldü"); }
          }}><RotateCcw /> Varsayılana dön</Button>
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input className={inputCls} placeholder="Sürüm notu (isteğe bağlı)" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
          <Button variant="primary" className="shrink-0" disabled={busy || over || !dirty} onClick={() => run(() => saveSoul(text, note), "Yeni SOUL sürümü kaydedildi").then(() => setNote(""))}>
            <Save /> Yeni sürüm olarak kaydet
          </Button>
        </div>
      </Card>

      <Card title="Dene" desc="Kaydedilmemiş SOUL metnini ana sohbet modeliyle örnek bir soruyla dener.">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input className={inputCls} value={question} maxLength={500} onChange={(e) => setQuestion(e.target.value)} aria-label="Örnek soru" />
          <Button className="shrink-0" disabled={trying || over} onClick={tryIt}>{trying ? <Loader2 className="animate-spin" /> : <FlaskConical />} Dene</Button>
        </div>
        {trial && (
          <div className="mt-3 rounded-md border border-border bg-bg p-3 text-[14px]">
            <Markdown text={trial.text} />
            <p className="mt-2 text-[12px] text-subtle">{(trial.ms / 1000).toFixed(1)} sn</p>
          </div>
        )}
      </Card>

      <Card title="Sürüm geçmişi" actions={<History className="size-4 text-subtle" />}>
        <ul className="divide-y divide-border">
          {versions.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13px]">
              <div className="min-w-0">
                <span className="font-medium text-fg">#{v.id}</span>{" "}
                {v.active && <Badge tone="success">Aktif</Badge>}
                <p className="truncate text-muted">{v.note || "Not yok"} · {fmtDate(v.createdAt)}</p>
              </div>
              {!v.active && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => confirm(`#${v.id} sürümünün içeriğiyle yeni bir sürüm oluşturulsun mu?`) && run(() => revertSoul(v.id), "Sürüme dönüldü")}>
                  Bu sürüme dön
                </Button>
              )}
            </li>
          ))}
          {versions.length === 0 && <li className="py-3 text-[13px] text-subtle">Henüz sürüm yok.</li>}
        </ul>
      </Card>
    </>
  );
}

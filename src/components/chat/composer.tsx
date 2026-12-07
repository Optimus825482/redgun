"use client";
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import type { FileUIPart } from "ai";
import { ArrowUp, Camera, FileText, ImagePlus, Loader2, Mic, Paperclip, ShieldCheck, Square, Table2, X } from "lucide-react";
import { toast } from "sonner";
import type { UploadResult } from "@/lib/ai/contracts";
import { cn } from "@/components/ui/cn";
import { useAppSettings, displayName } from "@/components/shell/app-context";
import { createRecognizer, imageToFilePart, type SpeechRec } from "./media";

export type ComposerHandle = { openSqlPaste: (prefill?: string) => void; focus: () => void };

type Doc = { key: string; name: string; text?: string; truncated?: boolean; uploading: boolean };

const SQL_PREFIX = "Aşağıdaki SQL sonucunu analiz et:\n";
const DOC_ACCEPT = ".pdf,.docx,.xlsx,.xls,.csv,.txt,.log,.sql,.md,application/pdf,text/plain,text/csv";

export function Composer({
  ref,
  conversationId,
  busy,
  onSend,
  onStop,
}: {
  ref?: Ref<ComposerHandle>;
  conversationId: string;
  busy: boolean;
  onSend: (msg: { text: string; files: FileUIPart[] }) => void;
  onStop: () => void;
}) {
  const { sttMode, assistantName } = useAppSettings();
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"chat" | "sql">("chat");
  const [docs, setDocs] = useState<Doc[]>([]);
  const [images, setImages] = useState<FileUIPart[]>([]);
  const [listening, setListening] = useState<false | "browser" | "recorder">(false);
  const [transcribing, setTranscribing] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const docInput = useRef<HTMLInputElement>(null);
  const imgInput = useRef<HTMLInputElement>(null);
  const camInput = useRef<HTMLInputElement>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);

  useImperativeHandle(ref, () => ({
    openSqlPaste(prefill = "") {
      setMode("sql");
      setText((t) => (t.trim() ? t : prefill));
      requestAnimationFrame(() => {
        const ta = taRef.current;
        if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
      });
    },
    focus: () => taRef.current?.focus(),
  }));

  // Otomatik büyüyen textarea
  useLayoutEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, mode === "sql" ? 360 : 220) + "px";
  }, [text, mode]);

  useEffect(() => () => { recRef.current?.stop(); mediaRef.current?.stop(); }, []);

  const uploading = docs.some((d) => d.uploading);
  const canSend = !busy && !uploading && !transcribing && (text.trim().length > 0 || images.length > 0 || docs.length > 0);

  function submit() {
    if (!canSend) return;
    if (listening) stopListening();
    let body = text.trim();
    if (mode === "sql" && body) body = SQL_PREFIX + body;
    for (const d of docs) if (d.text) body += `${body ? "\n\n" : ""}Ekli belge: ${d.name}\n${d.text}`;
    if (!body && images.length) body = "Ekteki görseli incele.";
    onSend({ text: body, files: images });
    setText("");
    setDocs([]);
    setImages([]);
    setMode("chat");
  }

  async function addImages(files: Iterable<File>) {
    for (const f of files) {
      if (!f.type.startsWith("image/")) continue;
      try {
        const part = await imageToFilePart(f);
        setImages((p) => [...p, part]);
      } catch {
        toast.error(`${f.name || "Görsel"} okunamadı`);
      }
    }
  }

  async function addDocs(files: Iterable<File>) {
    for (const f of files) {
      if (f.type.startsWith("image/")) { addImages([f]); continue; }
      const key = crypto.randomUUID();
      setDocs((p) => [...p, { key, name: f.name, uploading: true }]);
      const fd = new FormData();
      fd.append("file", f);
      fd.append("conversationId", conversationId);
      try {
        const res = await fetch("/api/upload", { method: "POST", body: fd });
        if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error ?? "Yükleme başarısız");
        const r = (await res.json()) as UploadResult;
        if (!r.text) throw new Error("Belgeden metin çıkarılamadı");
        setDocs((p) => p.map((d) => (d.key === key ? { ...d, name: r.filename || d.name, text: r.text, truncated: r.truncated, uploading: false } : d)));
        if (r.truncated) toast.message(`${r.filename}: belge uzun, kısaltılmış metin eklendi`);
      } catch (e) {
        setDocs((p) => p.filter((d) => d.key !== key));
        toast.error(`${f.name}: ${e instanceof Error ? e.message : "yüklenemedi"}`);
      }
    }
  }

  // ── Ses
  async function startListening() {
    const rec = sttMode === "provider" ? null : createRecognizer();
    if (rec) {
      const base = text.trim() ? text.trim() + " " : "";
      rec.onresult = (e) => {
        let s = "";
        for (let i = 0; i < e.results.length; i++) s += e.results[i][0].transcript;
        setText(base + s.trimStart());
      };
      rec.onerror = (e) => {
        if (e.error === "not-allowed") toast.error("Mikrofon izni verilmedi");
        else if (e.error !== "no-speech" && e.error !== "aborted") toast.error("Ses tanıma hatası: " + e.error);
      };
      rec.onend = () => { setListening(false); recRef.current = null; };
      recRef.current = rec;
      try { rec.start(); setListening("browser"); } catch { toast.error("Ses tanıma başlatılamadı"); }
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Bu tarayıcı ses kaydını desteklemiyor");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setListening(false);
        mediaRef.current = null;
        const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
        if (!blob.size) return;
        setTranscribing(true);
        try {
          const fd = new FormData();
          fd.append("file", blob, `kayit.${(mr.mimeType || "audio/webm").includes("mp4") ? "m4a" : "webm"}`);
          const res = await fetch("/api/stt", { method: "POST", body: fd });
          if (res.status === 400) {
            const j = (await res.json().catch(() => ({}))) as { error?: string };
            toast.error(j.error ?? "Ses tanıma ayarlı değil. Ayarlar’dan bir STT modeli ekleyebilirsin.");
            return;
          }
          if (!res.ok) throw new Error();
          const { text: t } = (await res.json()) as { text?: string };
          if (t) setText((p) => (p.trim() ? p.trim() + " " : "") + t.trim());
        } catch {
          toast.error("Ses metne çevrilemedi");
        } finally {
          setTranscribing(false);
        }
      };
      mediaRef.current = mr;
      mr.start();
      setListening("recorder");
    } catch {
      toast.error("Mikrofon izni verilmedi");
    }
  }
  function stopListening() {
    recRef.current?.stop();
    mediaRef.current?.stop();
  }

  const iconBtn =
    "inline-flex size-11 md:size-9 shrink-0 items-center justify-center rounded-md text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg disabled:opacity-40";

  return (
    <div className="mx-auto w-full max-w-3xl px-3 pb-3 md:px-6 md:pb-5 pb-safe">
      <div
        className={cn(
          "rounded-xl border bg-surface shadow-md transition-colors duration-150 focus-within:border-border-strong",
          mode === "sql" ? "border-accent/40" : "border-border",
        )}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files.length) addDocs(Array.from(e.dataTransfer.files));
        }}
      >
        {mode === "sql" && (
          <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-xs">
            <Table2 className="size-3.5 text-accent-text" />
            <span className="font-medium text-fg">SQL sonucu yapıştır</span>
            <span className="hidden items-center gap-1 text-subtle sm:inline-flex">
              <ShieldCheck className="size-3.5" /> Kişisel veriler gönderilmeden önce maskelenir
            </span>
            <button
              type="button"
              onClick={() => setMode("chat")}
              className="ml-auto inline-flex size-7 items-center justify-center rounded-sm text-muted hover:bg-surface-2 hover:text-fg"
              aria-label="SQL modunu kapat"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {(docs.length > 0 || images.length > 0) && (
          <div className="flex flex-wrap gap-2 px-3 pt-3">
            {images.map((img, i) => (
              <div key={i} className="group relative size-16 overflow-hidden rounded-md border border-border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={img.filename ?? "görsel"} className="size-full object-cover" />
                <button
                  type="button"
                  onClick={() => setImages((p) => p.filter((_, j) => j !== i))}
                  className="absolute right-0.5 top-0.5 inline-flex size-6 items-center justify-center rounded-full bg-black/70 text-white"
                  aria-label="Görseli kaldır"
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
            {docs.map((d) => (
              <div key={d.key} className="flex h-9 max-w-[240px] items-center gap-2 rounded-md border border-border bg-surface-2 pl-2.5 pr-1 text-xs">
                {d.uploading ? <Loader2 className="size-3.5 shrink-0 animate-spin text-muted" /> : <FileText className="size-3.5 shrink-0 text-accent-text" />}
                <span className="truncate text-fg">{d.name}</span>
                {d.truncated && <span className="shrink-0 text-warning">kısaltıldı</span>}
                <button
                  type="button"
                  onClick={() => setDocs((p) => p.filter((x) => x.key !== d.key))}
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted hover:text-fg"
                  aria-label={`${d.name} belgesini kaldır`}
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="relative">
          <textarea
            ref={taRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              const send = mode === "sql" ? e.ctrlKey || e.metaKey : !e.shiftKey;
              if (send) { e.preventDefault(); submit(); }
            }}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
              if (files.length) { e.preventDefault(); addImages(files); }
            }}
            rows={mode === "sql" ? 6 : 1}
            placeholder={
              listening ? "Dinliyorum…" : mode === "sql" ? "Sorgu sonucunu buraya yapıştır (tablo, CSV, JSON)… Ctrl+Enter ile gönder" : (assistantName.trim() ? `${assistantName.trim()}’a bir şey sor…` : "Bir şey sor…")
            }
            aria-label="Mesaj"
            className={cn(
              "block w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] leading-6 text-fg placeholder:text-subtle focus:outline-none",
              mode === "sql" && "font-mono text-[13px] leading-5",
            )}
          />
        </div>

        <div className="flex items-center gap-0.5 px-2 pb-2">
          <button type="button" className={iconBtn} onClick={() => docInput.current?.click()} aria-label="Belge ekle" title="Belge ekle (PDF, DOCX, XLSX, CSV, TXT)">
            <Paperclip className="size-[18px]" />
          </button>
          <button type="button" className={iconBtn} onClick={() => imgInput.current?.click()} aria-label="Görsel ekle" title="Görsel ekle (Ctrl+V ile ekran görüntüsü de yapıştırabilirsin)">
            <ImagePlus className="size-[18px]" />
          </button>
          <button type="button" className={cn(iconBtn, "md:hidden")} onClick={() => camInput.current?.click()} aria-label="Fotoğraf çek">
            <Camera className="size-[18px]" />
          </button>
          <button
            type="button"
            className={cn(iconBtn, mode === "sql" && "bg-accent-soft text-accent-text hover:bg-accent-soft hover:text-accent-text")}
            onClick={() => setMode((m) => (m === "sql" ? "chat" : "sql"))}
            aria-pressed={mode === "sql"}
            aria-label="SQL sonucu yapıştır"
            title="SQL sonucu yapıştır"
          >
            <Table2 className="size-[18px]" />
          </button>

          {listening && (
            <div className="ml-2 flex h-5 items-center gap-[3px]" aria-hidden>
              {[0, 1, 2, 3, 4].map((i) => (
                <span key={i} className="wave-bar h-full w-[3px] rounded-full bg-accent" style={{ animationDelay: `${i * 0.12}s` }} />
              ))}
              <span className="ml-2 text-xs text-muted">{listening === "recorder" ? "Kaydediliyor" : "Dinliyor"}</span>
            </div>
          )}
          {transcribing && (
            <span className="ml-2 inline-flex items-center gap-1.5 text-xs text-muted">
              <Loader2 className="size-3.5 animate-spin" /> Metne çevriliyor…
            </span>
          )}

          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => (listening ? stopListening() : startListening())}
              disabled={transcribing}
              className={cn(
                iconBtn,
                "rounded-full",
                listening && "bg-accent text-accent-fg animate-mic-ring hover:bg-accent-hover hover:text-accent-fg",
              )}
              aria-pressed={!!listening}
              aria-label={listening ? "Dinlemeyi durdur" : "Sesle yaz"}
              title={listening ? "Dinlemeyi durdur" : "Sesle yaz"}
            >
              <Mic className="size-[18px]" />
            </button>
            {busy ? (
              <button
                type="button"
                onClick={onStop}
                className="inline-flex size-11 items-center justify-center rounded-full bg-fg text-bg transition-opacity duration-150 hover:opacity-85 md:size-9"
                aria-label="Yanıtı durdur"
                title="Durdur"
              >
                <Square className="size-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={submit}
                disabled={!canSend}
                className="inline-flex size-11 items-center justify-center rounded-full bg-accent text-accent-fg shadow-xs transition-colors duration-150 hover:bg-accent-hover disabled:bg-surface-2 disabled:text-subtle disabled:shadow-none md:size-9"
                aria-label="Gönder"
                title={mode === "sql" ? "Gönder (Ctrl+Enter)" : "Gönder (Enter)"}
              >
                <ArrowUp className="size-[18px]" />
              </button>
            )}
          </div>
        </div>
      </div>
      <p className="mt-2 hidden text-center text-[11px] text-subtle md:block">
        {displayName(assistantName)} hata yapabilir; SQL’leri çalıştırmadan önce gözden geçir.
      </p>

      <input ref={docInput} type="file" accept={DOC_ACCEPT} multiple hidden onChange={(e) => { if (e.target.files) addDocs(Array.from(e.target.files)); e.target.value = ""; }} />
      <input ref={imgInput} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) addImages(Array.from(e.target.files)); e.target.value = ""; }} />
      <input ref={camInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { if (e.target.files) addImages(Array.from(e.target.files)); e.target.value = ""; }} />
    </div>
  );
}

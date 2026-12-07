"use client";
import type { FileUIPart } from "ai";

/** Görseli istemcide ≤2048px'e küçültüp JPEG 0.85 data URL'li FileUIPart'a çevirir. */
export async function imageToFilePart(file: File, max = 2048): Promise<FileUIPart> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const url = canvas.toDataURL("image/jpeg", 0.85);
  const base = (file.name || "ekran-goruntusu").replace(/\.[^.]+$/, "");
  return { type: "file", mediaType: "image/jpeg", url, filename: `${base}.jpg` };
}

/** Markdown'ı sesli okumaya uygun düz metne indirger. */
function speakable(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, " (kod bloğu) ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\[(KB|Şema|Arıza|Web|C4|Hafıza)[^\]]*\]/g, "")
    .replace(/[#*_>|~-]{1,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function speak(text: string, voiceName?: string | null, onEnd?: () => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(speakable(text));
  u.lang = "tr-TR";
  const voices = window.speechSynthesis.getVoices();
  u.voice = voices.find((v) => voiceName && v.name === voiceName) ?? voices.find((v) => v.lang?.toLowerCase().startsWith("tr")) ?? null;
  if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
  window.speechSynthesis.speak(u);
  return true;
}
export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}

// ── Web Speech API (tipler TS lib'de yok)
type SRResult = { isFinal: boolean; 0: { transcript: string } };
type SREvent = { resultIndex: number; results: ArrayLike<SRResult> };
export type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
export function createRecognizer(): SpeechRec | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return null;
  const r = new Ctor();
  r.lang = "tr-TR";
  r.continuous = true;
  r.interimResults = true;
  return r;
}
export type { SREvent };

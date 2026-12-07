"use client";
import { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveVoice } from "@/lib/settings/actions";
import { Card, Field, Notice, Toggle, selectCls, useAction } from "./ui";

export function VoiceSettings({ sttMode: m0, ttsEnabled: t0, ttsVoice: v0 }: { sttMode: string; ttsEnabled: boolean; ttsVoice: string | null }) {
  const { run, busy } = useAction();
  const [sttMode, setStt] = useState(m0);
  const [tts, setTts] = useState(t0);
  const [voice, setVoice] = useState(v0 ?? "");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const load = () => setVoices(speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("tr")));
    load();
    speechSynthesis.addEventListener("voiceschanged", load);
    return () => speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);

  function listen() {
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance("Merhaba, ben sizin Karmed destek asistanınızım.");
    u.lang = "tr-TR";
    const v = voices.find((x) => x.name === voice);
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }

  return (
    <Card title="Ses" desc="Sesle soru sorma ve yanıtların sesli okunması.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ses→yazı (STT) modu" hint={sttMode === "provider" ? "Model Rolleri sekmesinde bir STT modeli atanmış olmalı." : "Tarayıcının konuşma tanıma özelliği kullanılır."}>
          <select className={selectCls} value={sttMode} onChange={(e) => setStt(e.target.value)}><option value="browser">Tarayıcı</option><option value="provider">Sağlayıcı (stt rolü)</option></select>
        </Field>
        <div className="flex items-end pb-2"><Toggle checked={tts} onChange={setTts} label="Sesli yanıt" /></div>
        <Field label="Türkçe ses" className="sm:col-span-2" hint="Sesler cihazınıza göre değişir.">
          <div className="flex gap-2">
            <select className={selectCls} value={voice} onChange={(e) => setVoice(e.target.value)}>
              <option value="">Varsayılan (cihaz)</option>
              {voices.map((v) => <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>)}
              {voice && !voices.some((v) => v.name === voice) && <option value={voice}>{voice}</option>}
            </select>
            <Button className="shrink-0" onClick={listen}><Volume2 /> Dinle</Button>
          </div>
        </Field>
      </div>
      {voices.length === 0 && <div className="mt-3"><Notice tone="warning">Bu cihazda Türkçe ses bulunamadı; varsayılan ses kullanılacak.</Notice></div>}
      <div className="mt-4 flex justify-end">
        <Button variant="primary" disabled={busy} onClick={() => run(() => saveVoice({ sttMode, ttsEnabled: tts, ttsVoice: voice || null }), "Ses ayarları kaydedildi")}>Kaydet</Button>
      </div>
    </Card>
  );
}

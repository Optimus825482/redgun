import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import { VoiceSettings } from "@/components/settings/voice-settings";

export const metadata: Metadata = { title: "Ayarlar · Ses" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await getSettings();
  return <VoiceSettings sttMode={s.sttMode} ttsEnabled={s.ttsEnabled} ttsVoice={s.ttsVoice} />;
}

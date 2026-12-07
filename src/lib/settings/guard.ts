import "server-only";
import { isAuthenticated } from "@/lib/security/session";

export type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export async function guard() {
  if (!(await isAuthenticated())) throw new Error("Oturum gerekli");
}

/** Hata → Türkçe kısa mesaj */
export function trError(e: unknown): string {
  const raw = e instanceof Error ? `${e.name} ${e.message} ${(e as { cause?: unknown }).cause ?? ""}` : String(e);
  if (/TimeoutError|aborted|timeout/i.test(raw)) return "Zaman aşımı: sunucu yanıt vermedi";
  if (/ENOTFOUND|ECONNREFUSED|fetch failed|EAI_AGAIN|ECONNRESET/i.test(raw)) return "Sunucuya bağlanılamadı (adresi ve ağ erişimini kontrol edin)";
  if (/\b(401|403)\b|invalid.*key|unauthorized|authentication|incorrect api key/i.test(raw)) return "Kimlik doğrulama başarısız: API anahtarı geçersiz olabilir";
  if (/\b404\b/.test(raw)) return "Adres veya model bulunamadı (404)";
  if (/\b429\b|rate/i.test(raw)) return "İstek sınırı aşıldı (429)";
  if (/\b(500|502|503)\b/.test(raw)) return "Sağlayıcı tarafında hata (5xx)";
  return (e instanceof Error ? e.message : String(e)).slice(0, 240) || "Bilinmeyen hata";
}

export function httpMessage(status: number): string {
  if (status === 401 || status === 403) return "Kimlik doğrulama başarısız: API anahtarı geçersiz olabilir";
  if (status === 404) return "Adres bulunamadı (404): base URL'i kontrol edin";
  if (status === 429) return "İstek sınırı aşıldı (429)";
  return `Sağlayıcı hata döndürdü (HTTP ${status})`;
}

import { requireAuth } from "@/lib/security/session";
import { getModelForRole } from "@/lib/ai/registry";
import { decrypt } from "@/lib/security/crypto";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const deny = await requireAuth();
  if (deny) return deny;
  const stt = await getModelForRole("stt");
  if (!stt) return Response.json({ error: "Ses tanıma modeli atanmamış. Ayarlar → LLM Sağlayıcıları'ndan bir modeli 'Ses (STT)' rolüne atayın." }, { status: 400 });
  if (stt.provider.kind !== "openai") return Response.json({ error: "STT için OpenAI-uyumlu bir sağlayıcı gerekli." }, { status: 400 });

  let audio: Blob | null = null;
  const ct = req.headers.get("content-type") ?? "";
  if (ct.startsWith("multipart/form-data")) {
    const f = (await req.formData()).get("file");
    audio = f instanceof Blob ? f : null;
  } else {
    const buf = await req.arrayBuffer();
    audio = buf.byteLength ? new Blob([buf], { type: ct || "audio/webm" }) : null;
  }
  if (!audio || audio.size === 0) return Response.json({ error: "Ses verisi boş" }, { status: 400 });
  if (audio.size > 25 * 1024 * 1024) return Response.json({ error: "Ses kaydı 25 MB sınırını aşıyor" }, { status: 413 });

  const ext = audio.type.includes("ogg") ? "ogg" : audio.type.includes("mp4") || audio.type.includes("m4a") ? "m4a" : audio.type.includes("wav") ? "wav" : "webm";
  const fd = new FormData();
  fd.append("file", audio, `kayit.${ext}`);
  fd.append("model", stt.row.modelName);
  fd.append("language", "tr");
  const res = await fetch(`${stt.provider.baseUrl.replace(/\/+$/, "")}/audio/transcriptions`, {
    method: "POST",
    headers: { authorization: `Bearer ${decrypt(stt.provider.apiKeyEnc)}` },
    body: fd,
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) return Response.json({ error: `Ses tanıma hatası ${res.status}: ${(await res.text()).slice(0, 200)}` }, { status: 502 });
  const j = (await res.json()) as { text?: string };
  return Response.json({ text: (j.text ?? "").trim() });
}

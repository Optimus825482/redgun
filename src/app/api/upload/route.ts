import { requireAuth } from "@/lib/security/session";
import { db, schema } from "@/lib/db/client";
import type { UploadResult } from "@/lib/ai/contracts";

export const runtime = "nodejs";
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_CHARS = 60_000;

async function extract(file: File, buf: Buffer): Promise<string> {
  const name = file.name.toLowerCase();
  const mime = file.type;
  if (mime === "application/pdf" || name.endsWith(".pdf")) {
    const { extractText } = await import("unpdf");
    return (await extractText(new Uint8Array(buf), { mergePages: true })).text;
  }
  if (name.endsWith(".docx") || mime.includes("wordprocessingml")) {
    const mammoth = (await import("mammoth")).default;
    return (await mammoth.extractRawText({ buffer: buf })).value;
  }
  if (/\.(xlsx|xls|csv)$/.test(name) || mime.includes("spreadsheet") || mime === "text/csv") {
    const XLSX = await import("xlsx");
    const wb = XLSX.read(buf, { type: "buffer" });
    return wb.SheetNames.map((s) => `## ${s}\n${XLSX.utils.sheet_to_csv(wb.Sheets[s])}`).join("\n\n");
  }
  if (mime.startsWith("text/") || /\.(txt|md|log|sql|json|xml)$/.test(name)) return buf.toString("utf8");
  throw new Error("Desteklenmeyen dosya türü. PDF, DOCX, XLSX, CSV, TXT veya görsel yükleyin.");
}

export async function POST(req: Request) {
  const deny = await requireAuth();
  if (deny) return deny;
  const url = new URL(req.url);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Dosya bulunamadı (alan adı: file)" }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "Dosya 25 MB sınırını aşıyor" }, { status: 413 });
  const conversationId = (form?.get("conversationId") as string | null) || url.searchParams.get("conversationId");

  if (file.type.startsWith("image/")) {
    const [row] = await db.insert(schema.uploads).values({ conversationId, filename: file.name, mime: file.type, bytes: file.size })
      .returning({ id: schema.uploads.id });
    const out: UploadResult = { id: row.id, filename: file.name, mime: file.type, kind: "image" };
    return Response.json(out);
  }

  let full: string;
  try {
    full = (await extract(file, Buffer.from(await file.arrayBuffer()))).replace(/\u0000/g, "").trim();
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Metin çıkarılamadı" }, { status: 415 });
  }
  const truncated = full.length > MAX_CHARS;
  const text = truncated ? full.slice(0, MAX_CHARS) : full;
  const [row] = await db.insert(schema.uploads)
    .values({ conversationId, filename: file.name, mime: file.type || "application/octet-stream", bytes: file.size, extractedText: text })
    .returning({ id: schema.uploads.id });

  if (url.searchParams.get("kb") === "1" && full) {
    const { ingestDocument } = await import("@/lib/kb/ingest");
    await ingestDocument({ title: file.name.replace(/\.[^.]+$/, ""), text: full, sourcePath: file.name, origin: "upload" });
  }
  const out: UploadResult = { id: row.id, filename: file.name, mime: file.type, kind: "document", text, truncated };
  return Response.json(out);
}

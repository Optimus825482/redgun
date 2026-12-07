import { z } from "zod";
import { requireAuth } from "@/lib/security/session";
import { createReminder, listReminders } from "@/lib/routines/service";

export const dynamic = "force-dynamic";

const body = z.object({ title: z.string().trim().min(1).max(200), note: z.string().max(1000).nullish(), dueAt: z.iso.datetime({ offset: true }) });

export async function GET(req: Request) {
  const deny = await requireAuth();
  if (deny) return deny;
  const status = new URL(req.url).searchParams.get("status") === "all" ? "all" : "pending";
  return Response.json(await listReminders(status));
}

export async function POST(req: Request) {
  const deny = await requireAuth();
  if (deny) return deny;
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Geçersiz istek: başlık ve geçerli bir zaman gerekli" }, { status: 400 });
  const dueAt = new Date(p.data.dueAt);
  if (dueAt.getTime() < Date.now() - 60_000) return Response.json({ error: "Hatırlatma zamanı geçmişte olamaz" }, { status: 400 });
  return Response.json(await createReminder({ title: p.data.title, note: p.data.note, dueAt, createdBy: "user" }));
}

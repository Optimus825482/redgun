import { requireAuth } from "@/lib/security/session";
import { sendPushToAll } from "@/lib/push";

export async function POST() {
  const deny = await requireAuth();
  if (deny) return deny;
  const n = await sendPushToAll({ title: "REDGUN", body: "Test bildirimi: bildirimler bu cihazda çalışıyor.", tag: "redgun-test", url: "/gorevler" });
  if (!n) return Response.json({ error: "Kayıtlı cihaz yok ya da gönderim başarısız" }, { status: 400 });
  return Response.json({ ok: true, sent: n });
}

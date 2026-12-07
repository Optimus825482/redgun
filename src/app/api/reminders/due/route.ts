import { requireAuth } from "@/lib/security/session";
import { dispatchDueReminders, getActiveAlarms } from "@/lib/routines/service";

export const dynamic = "force-dynamic";

// Zamanı gelenleri ateşler (sunucu döngüsü de aynısını yapar), ardından onaylanmamış aktif alarmları döner.
export async function GET() {
  const deny = await requireAuth();
  if (deny) return deny;
  await dispatchDueReminders();
  return Response.json(await getActiveAlarms());
}

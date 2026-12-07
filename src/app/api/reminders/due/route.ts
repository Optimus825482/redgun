import { requireAuth } from "@/lib/security/session";
import { getDueReminders } from "@/lib/routines/service";

export const dynamic = "force-dynamic";

export async function GET() {
  const deny = await requireAuth();
  if (deny) return deny;
  return Response.json(await getDueReminders());
}

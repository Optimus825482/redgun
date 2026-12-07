import { requireAuth } from "@/lib/security/session";
import { getTodayRoutines } from "@/lib/routines/service";

export const dynamic = "force-dynamic";

export async function GET() {
  const deny = await requireAuth();
  if (deny) return deny;
  return Response.json(await getTodayRoutines());
}

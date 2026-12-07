import { requireAuth } from "@/lib/security/session";
import { getVapid } from "@/lib/push";

export async function GET() {
  const deny = await requireAuth();
  if (deny) return deny;
  return Response.json({ publicKey: (await getVapid()).publicKey });
}

import "server-only";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";

/** "-7", "7", "hata -7", "C4 hata kodu: −7" → { code, signed } */
export function normalizeC4Input(input: string): { code: string; signed: boolean } | null {
  const m = /(?<![A-Za-z\d])([-−–]?)\s*(\d{1,4})(?!\d)/.exec(input.trim());
  if (!m) return null;
  const n = String(Number(m[2]));
  return m[1] ? { code: n === "0" ? "0" : `-${n}`, signed: true } : { code: n, signed: false };
}

/**
 * C4 hata kodunu yapısal tablodan bulur. İşaretsiz girişte ("7") hem Server (7) hem Terminal (-7) kodu
 * varsa tam eşleşen döner ve diğerinin açıklaması meaning'e not olarak eklenir; yalnızca biri varsa o döner.
 */
export async function lookupC4Code(code: string): Promise<{ code: string; meaning: string; action: string } | null> {
  const n = normalizeC4Input(code);
  if (!n) return null;
  const candidates = n.signed || n.code === "0" ? [n.code] : [n.code, `-${n.code}`];
  const rows = await db.select().from(schema.c4ErrorCodes).where(inArray(schema.c4ErrorCodes.code, candidates));
  const exact = rows.find((r) => r.code === n.code);
  const other = rows.find((r) => r.code !== n.code);
  if (exact && other) {
    return { ...exact, meaning: `${exact.meaning} (Not: ${other.code} kodu da var — ${other.meaning}: ${other.action})` };
  }
  const r = exact ?? other;
  return r ? { code: r.code, meaning: r.meaning, action: r.action } : null;
}

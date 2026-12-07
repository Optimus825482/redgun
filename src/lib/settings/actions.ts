"use server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { desc, eq, ilike, or, sql } from "drizzle-orm";
import { generateText, isStepCount } from "ai";
import { z } from "zod";
import { db, schema } from "@/lib/db/client";
import { getSettings } from "@/lib/settings";
import { getModelForRole } from "@/lib/ai/registry";
import { buildInstructions } from "@/lib/ai/prompt";
import { buildTools } from "@/lib/ai/tools";
import { REMINDER_TOOL_NAMES, TOOL_NAMES } from "@/lib/ai/contracts";
import { createSession, destroySession, hashPassword, verifyPassword } from "@/lib/security/session";
import { guard, trError, type R } from "./guard";

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof z.ZodError ? (e.issues[0]?.message ?? "Geçersiz değer") : trError(e) });
const touch = () => ({ updatedAt: new Date() });

// ───────── Asistan ─────────
export async function saveAssistant(input: { assistantName: string; responseLength: string; userProfile?: string }): Promise<R> {
  try {
    await guard();
    const v = z.object({
      assistantName: z.string().trim().max(40, "Asistan adı en fazla 40 karakter"),
      responseLength: z.enum(["kisa", "normal", "detayli"]),
      userProfile: z.string().trim().max(4000, "Tamer hakkındaki bilgiler en fazla 4.000 karakter").optional(),
    }).parse(input);
    await db.update(schema.appSettings).set({ ...v, ...touch() }).where(eq(schema.appSettings.id, 1));
    return { ok: true };
  } catch (e) { return fail(e); }
}

const SOUL_MAX = 8000;

async function insertSoul(content: string, note: string) {
  await db.transaction(async (tx) => {
    await tx.update(schema.soulVersions).set({ active: false }).where(eq(schema.soulVersions.active, true));
    await tx.insert(schema.soulVersions).values({ content, active: true, note });
  });
}

export async function saveSoul(content: string, note?: string): Promise<R> {
  try {
    await guard();
    const c = z.string().trim().min(20, "SOUL en az 20 karakter olmalı").max(SOUL_MAX, `SOUL en fazla ${SOUL_MAX} karakter olabilir`).parse(content);
    await insertSoul(c, (note ?? "").trim().slice(0, 120) || "Elle düzenlendi");
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function revertSoul(id: number): Promise<R> {
  try {
    await guard();
    const [v] = await db.select().from(schema.soulVersions).where(eq(schema.soulVersions.id, id));
    if (!v) return { ok: false, error: "Sürüm bulunamadı" };
    await insertSoul(v.content, `Sürüm #${id} içeriğine dönüldü`);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function getDefaultSoul(): Promise<R<{ content: string }>> {
  try {
    await guard();
    return { ok: true, content: await readFile(path.join(process.cwd(), "soul", "default-soul.md"), "utf8") };
  } catch (e) { return fail(e); }
}

/** SOUL denemesi için yalnız okuma yapan araçlar (kayıt/hatırlatıcı oluşturan araçlar hariç). */
function readOnlyTools(settings: Awaited<ReturnType<typeof getSettings>>) {
  const all = buildTools({ conversationId: "soul-deneme", settings });
  const blocked = new Set<string>([TOOL_NAMES.saveIncident, ...Object.values(REMINDER_TOOL_NAMES)]);
  blocked.delete(REMINDER_TOOL_NAMES.listReminders);
  blocked.delete(REMINDER_TOOL_NAMES.listRoutineTasks);
  return Object.fromEntries(Object.entries(all).filter(([k]) => !blocked.has(k))) as Partial<typeof all>;
}

export async function trySoul(content: string, question: string): Promise<R<{ text: string; ms: number }>> {
  try {
    await guard();
    const m = await getModelForRole("chat");
    if (!m) return { ok: false, error: "Önce Model Rolleri sekmesinden bir ana sohbet (chat) modeli atayın" };
    const settings = await getSettings();
    const shown = settings.assistantName.trim() || "(henüz bir adın yok; kendine ad uydurma, kendinden asistan diye bahset)";
    const t0 = Date.now();
    const { text } = await generateText({
      model: m.model,
      instructions: buildInstructions({ settings, soul: content.replaceAll("{{asistan_adi}}", shown) }),
      prompt: question.slice(0, 500) || "Kendini kısaca tanıt",
      tools: readOnlyTools(settings),
      stopWhen: isStepCount(5),
      maxOutputTokens: 1200,
      abortSignal: AbortSignal.timeout(60_000),
    });
    return { ok: true, text: text.trim() || "(boş yanıt)", ms: Date.now() - t0 };
  } catch (e) { return fail(e); }
}

// ───────── Ses / Karmed ─────────
export async function saveVoice(input: { sttMode: string; ttsEnabled: boolean; ttsVoice: string | null }): Promise<R> {
  try {
    await guard();
    const v = z.object({ sttMode: z.enum(["browser", "provider"]), ttsEnabled: z.boolean(), ttsVoice: z.string().max(200).nullable() }).parse(input);
    await db.update(schema.appSettings).set({ ...v, ...touch() }).where(eq(schema.appSettings.id, 1));
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function saveKarmed(input: { oracleVersion: string; schemaOwner: string; dbPrivilege: string }): Promise<R> {
  try {
    await guard();
    const v = z.object({
      oracleVersion: z.enum(["11g", "12c+"]),
      schemaOwner: z.string().trim().min(1, "Şema sahibi boş olamaz").max(60).regex(/^[A-Za-z0-9_$#]+$/, "Şema sahibi yalnız harf, rakam ve _ içerebilir").transform((s) => s.toUpperCase()),
      dbPrivilege: z.enum(["dba", "catalog", "hbys", "unknown"]),
    }).parse(input);
    await db.update(schema.appSettings).set({ ...v, ...touch() }).where(eq(schema.appSettings.id, 1));
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ───────── Hafıza ─────────
export type MemRow = { id: number; title: string; body: string; invalidated: boolean; verified?: boolean; meta: string };

export async function listMemory(kind: "fact" | "procedure", q: string): Promise<R<{ rows: MemRow[] }>> {
  try {
    await guard();
    const needle = `%${q.trim().replace(/[%_]/g, "")}%`;
    if (kind === "fact") {
      const f = schema.facts;
      const rows = await db.select().from(f).where(q.trim() ? or(ilike(f.subject, needle), ilike(f.content, needle)) : undefined).orderBy(desc(f.updatedAt)).limit(100);
      return { ok: true, rows: rows.map((r) => ({ id: r.id, title: r.subject, body: r.content, invalidated: r.invalidated, meta: `güven ${Math.round(r.confidence * 100)}% · ${r.seenCount} kez görüldü` })) };
    }
    const p = schema.procedures;
    const rows = await db.select().from(p).where(q.trim() ? or(ilike(p.title, needle), ilike(p.trigger, needle)) : undefined).orderBy(desc(p.updatedAt)).limit(100);
    return {
      ok: true,
      rows: rows.map((r) => ({
        id: r.id, title: r.title, body: `Tetikleyici: ${r.trigger}\n` + r.steps.map((s) => `${s.n}. ${s.action}`).join("\n"),
        invalidated: r.invalidated, verified: r.verified, meta: `${r.module ?? "Genel"} · ${r.uses} kullanım`,
      })),
    };
  } catch (e) { return fail(e); }
}

export async function markMemory(kind: "fact" | "procedure", id: number, patch: { invalidated?: boolean; verified?: boolean }): Promise<R> {
  try {
    await guard();
    const t = kind === "fact" ? schema.facts : schema.procedures;
    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.invalidated !== undefined) set.invalidated = patch.invalidated;
    if (kind === "procedure" && patch.verified !== undefined) set.verified = patch.verified;
    await db.update(t).set(set).where(eq(t.id, id));
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ───────── Güvenlik ─────────
export async function changePassword(input: { current: string; next: string; again: string }): Promise<R> {
  try {
    await guard();
    if (input.next !== input.again) return { ok: false, error: "Yeni şifreler eşleşmiyor" };
    if (input.next.length < 8 || !/[A-Za-z]/.test(input.next) || !/\d/.test(input.next)) return { ok: false, error: "Yeni şifre en az 8 karakter olmalı ve harf ile rakam içermeli" };
    const s = await getSettings();
    if (!(await verifyPassword(s.passwordHash, input.current).catch(() => false))) return { ok: false, error: "Mevcut şifre yanlış" };
    if (input.next === input.current) return { ok: false, error: "Yeni şifre mevcut şifreyle aynı olamaz" };
    const sv = s.sessionVersion + 1;
    await db.update(schema.appSettings).set({ passwordHash: await hashPassword(input.next), passwordIsDefault: false, sessionVersion: sv, ...touch() }).where(eq(schema.appSettings.id, 1));
    await createSession(sv); // bu cihaz oturumda kalır, diğerleri düşer
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function logoutAllDevices(): Promise<R> {
  try {
    await guard();
    await db.update(schema.appSettings).set({ sessionVersion: sql`${schema.appSettings.sessionVersion} + 1`, ...touch() }).where(eq(schema.appSettings.id, 1));
    await destroySession();
    return { ok: true };
  } catch (e) { return fail(e); }
}


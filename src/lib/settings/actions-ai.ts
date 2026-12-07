"use server";
import { asc, eq, ne, and } from "drizzle-orm";
import { generateText, tool } from "ai";
import { z } from "zod";
import { db, schema } from "@/lib/db/client";
import { buildLanguageModel } from "@/lib/ai/registry";
import { callEmbeddings, ensureVectorIndex } from "@/lib/embed";
import { reembedAll, pendingEmbeddingJobs } from "@/lib/embed/worker";
import { decrypt, encrypt } from "@/lib/security/crypto";
import { guard, httpMessage, trError, type R } from "./guard";
import { SEARCH_KINDS, SEARCH_PROVIDERS } from "@/lib/web/providers";
import { searchWith } from "@/lib/web/search";
import { fetchPage } from "@/lib/web/fetch";

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof z.ZodError ? (e.issues[0]?.message ?? "Geçersiz değer") : trError(e) });
const url = z.string().trim().url("Geçerli bir base URL girin (https://…)").refine((u) => /^https?:\/\//.test(u), "URL http(s):// ile başlamalı").transform((u) => u.replace(/\/+$/, ""));

// ───────── LLM sağlayıcıları ─────────
const providerIn = z.object({
  id: z.number().int().optional(),
  name: z.string().trim().min(1, "Sağlayıcı adı gerekli").max(60),
  kind: z.enum(["openai", "anthropic"]),
  baseUrl: url,
  apiKey: z.string().trim().optional(),
  enabled: z.boolean(),
});

export async function saveProvider(input: z.input<typeof providerIn>): Promise<R> {
  try {
    await guard();
    const v = providerIn.parse(input);
    if (v.id) {
      const set: Partial<typeof schema.llmProviders.$inferInsert> = { name: v.name, kind: v.kind, baseUrl: v.baseUrl, enabled: v.enabled };
      if (v.apiKey) set.apiKeyEnc = encrypt(v.apiKey); // boşsa eskisi korunur
      await db.update(schema.llmProviders).set(set).where(eq(schema.llmProviders.id, v.id));
    } else {
      if (!v.apiKey) return { ok: false, error: "API anahtarı gerekli" };
      await db.insert(schema.llmProviders).values({ name: v.name, kind: v.kind, baseUrl: v.baseUrl, enabled: v.enabled, apiKeyEnc: encrypt(v.apiKey) });
    }
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function deleteProvider(id: number): Promise<R> {
  try { await guard(); await db.delete(schema.llmProviders).where(eq(schema.llmProviders.id, id)); return { ok: true }; } catch (e) { return fail(e); }
}

async function anthropicHeaders(key: string) { return { "x-api-key": key, "anthropic-version": "2023-06-01" }; }

export async function testProvider(input: { id?: number; kind: string; baseUrl: string; apiKey?: string }): Promise<R<{ ms: number; models: string[]; message: string }>> {
  try {
    await guard();
    let key = input.apiKey?.trim() ?? "";
    if (!key && input.id) {
      const [p] = await db.select().from(schema.llmProviders).where(eq(schema.llmProviders.id, input.id));
      if (p) key = decrypt(p.apiKeyEnc);
    }
    if (!key) return { ok: false, error: "API anahtarı gerekli" };
    const base = url.parse(input.baseUrl);
    const anth = input.kind === "anthropic";
    const headers: Record<string, string> = anth ? await anthropicHeaders(key) : { authorization: `Bearer ${key}` };
    const t0 = Date.now();
    const res = await fetch(`${base}/models`, { headers, signal: AbortSignal.timeout(20_000) });
    if (res.ok) {
      const j = (await res.json().catch(() => ({}))) as { data?: Array<{ id?: string }> };
      const models = (j.data ?? []).map((m) => m.id).filter((x): x is string => !!x);
      return { ok: true, ms: Date.now() - t0, models, message: `Bağlantı başarılı, ${models.length} model bulundu` };
    }
    if (anth && res.status === 404) {
      const r2 = await fetch(`${base}/messages`, {
        method: "POST", headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ model: "claude-haiku-4-5", max_tokens: 1, messages: [{ role: "user", content: "Merhaba" }] }),
        signal: AbortSignal.timeout(20_000),
      });
      // 401/403 → anahtar hatalı; 400/404 (model yok) → adres ve anahtar çalışıyor
      if (r2.status === 401 || r2.status === 403) return { ok: false, error: httpMessage(r2.status) };
      if (r2.ok || r2.status === 400 || r2.status === 404 || r2.status === 422) return { ok: true, ms: Date.now() - t0, models: [], message: "Bağlantı çalışıyor (model listesi sağlanmıyor)" };
      return { ok: false, error: httpMessage(r2.status) };
    }
    return { ok: false, error: httpMessage(res.status) };
  } catch (e) { return fail(e); }
}

// ───────── LLM modelleri ─────────
const modelIn = z.object({
  id: z.number().int().optional(),
  providerId: z.number().int(),
  modelName: z.string().trim().min(1, "Model adı gerekli").max(200),
  label: z.string().trim().max(80).optional(),
  capabilities: z.object({ vision: z.boolean().optional(), tools: z.boolean().optional(), stt: z.boolean().optional() }),
  contextWindow: z.number().int().min(1000, "Bağlam uzunluğu en az 1000").max(10_000_000).nullable(),
});

export async function saveModel(input: z.input<typeof modelIn>): Promise<R> {
  try {
    await guard();
    const { id, ...v } = modelIn.parse(input);
    const row = { ...v, label: v.label || null };
    if (id) await db.update(schema.llmModels).set(row).where(eq(schema.llmModels.id, id));
    else await db.insert(schema.llmModels).values(row);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function deleteModel(id: number): Promise<R> {
  try { await guard(); await db.delete(schema.llmModels).where(eq(schema.llmModels.id, id)); return { ok: true }; } catch (e) { return fail(e); }
}

export async function testModel(id: number): Promise<R<{ text: string; ms: number }>> {
  try {
    await guard();
    const [r] = await db.select({ m: schema.llmModels, p: schema.llmProviders }).from(schema.llmModels)
      .innerJoin(schema.llmProviders, eq(schema.llmModels.providerId, schema.llmProviders.id)).where(eq(schema.llmModels.id, id));
    if (!r) return { ok: false, error: "Model bulunamadı" };
    if (r.m.capabilities.stt) return { ok: false, error: "Ses→yazı (STT) modelleri bu testle denenemez; ses sekmesinden mikrofonla deneyin" };
    const t0 = Date.now();
    let res: R<{ text: string; ms: number }>;
    try {
      const model = buildLanguageModel(r.p, r.m.modelName);
      const { text } = await generateText({
        model,
        prompt: "Merhaba, tek cümleyle Türkçe kendini tanıt",
        maxOutputTokens: 60,
        abortSignal: AbortSignal.timeout(30_000),
      });
      const ms = Date.now() - t0;
      // Araç çağırma desteği (ana sohbet için gerekli)
      let tools = "";
      if (r.m.capabilities.tools !== false) {
        try {
          const t = await generateText({
            model,
            prompt: "Şu an saat kaç? Yanıtlamak için mutlaka saat_kac aracını çağır.",
            tools: { saat_kac: tool({ description: "Şu anki saati döndürür", inputSchema: z.object({}), execute: async () => "14:00" }) },
            maxOutputTokens: 200,
            abortSignal: AbortSignal.timeout(30_000),
          });
          tools = t.toolCalls.length ? " · Araç çağırma: destekleniyor" : " · Araç çağırma: model aracı çağırmadı (ana sohbet için uygun olmayabilir)";
        } catch (e) {
          tools = ` · Araç çağırma desteklenmiyor: ${trError(e).slice(0, 120)}`;
        }
      }
      res = { ok: true, text: (text.trim() || "(boş yanıt)") + tools, ms };
    } catch (e) { res = fail(e); }
    await db.update(schema.llmModels).set({
      lastTestAt: new Date(), lastTestOk: res.ok,
      lastTestMessage: (res.ok ? `${res.text} (${res.ms} ms)` : res.error).slice(0, 300),
    }).where(eq(schema.llmModels.id, id));
    return res;
  } catch (e) { return fail(e); }
}

const ROLES = ["chat", "vision", "fast", "fallback", "stt"] as const;
export async function saveRole(role: string, modelId: number | null): Promise<R> {
  try {
    await guard();
    const r = z.enum(ROLES).parse(role);
    if (r === "chat" && !modelId) return { ok: false, error: "Ana sohbet (chat) rolü boş bırakılamaz" };
    await db.insert(schema.modelRoles).values({ role: r, modelId }).onConflictDoUpdate({ target: schema.modelRoles.role, set: { modelId } });
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ───────── Embedding ─────────
export async function saveEmbProvider(input: { kind: string; baseUrl: string; apiKey?: string }): Promise<R> {
  try {
    await guard();
    const v = z.object({ kind: z.enum(["voyage", "openai"]), baseUrl: url, apiKey: z.string().trim().optional() }).parse(input);
    const [p] = await db.select().from(schema.embeddingProviders).orderBy(asc(schema.embeddingProviders.id)).limit(1);
    const name = v.kind === "voyage" ? "Voyage AI" : "OpenAI uyumlu";
    if (p) {
      const set: Partial<typeof schema.embeddingProviders.$inferInsert> = { kind: v.kind, baseUrl: v.baseUrl, name };
      if (v.apiKey) set.apiKeyEnc = encrypt(v.apiKey);
      await db.update(schema.embeddingProviders).set(set).where(eq(schema.embeddingProviders.id, p.id));
    } else {
      if (!v.apiKey) return { ok: false, error: "API anahtarı gerekli" };
      await db.insert(schema.embeddingProviders).values({ kind: v.kind, baseUrl: v.baseUrl, name, apiKeyEnc: encrypt(v.apiKey) });
    }
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function addEmbModel(input: { modelName: string; dimensions: number; kind: string }): Promise<R> {
  try {
    await guard();
    const v = z.object({
      modelName: z.string().trim().min(1, "Model adı gerekli").max(100),
      dimensions: z.number().int().refine((d) => [256, 512, 1024, 2048].includes(d), "Boyut 256, 512, 1024 veya 2048 olmalı"),
      kind: z.enum(["embed", "rerank"]),
    }).parse(input);
    const [p] = await db.select().from(schema.embeddingProviders).orderBy(asc(schema.embeddingProviders.id)).limit(1);
    if (!p) return { ok: false, error: "Önce embedding sağlayıcısını ve API anahtarını kaydedin" };
    await db.insert(schema.embeddingModels).values({ providerId: p.id, ...v });
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function deleteEmbModel(id: number): Promise<R> {
  try {
    await guard();
    const [m] = await db.select().from(schema.embeddingModels).where(eq(schema.embeddingModels.id, id));
    if (m?.active) return { ok: false, error: "Aktif model silinemez; önce başka bir modeli aktif yapın" };
    await db.delete(schema.embeddingModels).where(eq(schema.embeddingModels.id, id));
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function testEmbModel(id: number): Promise<R<{ message: string; ms: number }>> {
  try {
    await guard();
    const [r] = await db.select({ m: schema.embeddingModels, p: schema.embeddingProviders }).from(schema.embeddingModels)
      .innerJoin(schema.embeddingProviders, eq(schema.embeddingModels.providerId, schema.embeddingProviders.id)).where(eq(schema.embeddingModels.id, id));
    if (!r) return { ok: false, error: "Model bulunamadı" };
    const t0 = Date.now();
    let res: R<{ message: string; ms: number }>;
    try {
      if (r.m.kind === "rerank") {
        const resp = await fetch(`${r.p.baseUrl.replace(/\/+$/, "")}/rerank`, {
          method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${decrypt(r.p.apiKeyEnc)}` },
          body: JSON.stringify({ model: r.m.modelName, query: "test", documents: ["deneme metni", "başka metin"], top_k: 1 }),
          signal: AbortSignal.timeout(30_000),
        });
        if (!resp.ok) throw new Error(httpMessage(resp.status));
        res = { ok: true, message: "Yeniden sıralama (rerank) çalışıyor", ms: Date.now() - t0 };
      } else {
        const [v] = await callEmbeddings(r.p, r.m.modelName, r.m.dimensions, ["test"], "query");
        if (!v || v.length !== r.m.dimensions) throw new Error(`Boyut uyuşmuyor: beklenen ${r.m.dimensions}, gelen ${v?.length ?? 0}`);
        res = { ok: true, message: `Vektör boyutu doğrulandı (${v.length})`, ms: Date.now() - t0 };
      }
    } catch (e) { res = fail(e); }
    await db.update(schema.embeddingModels).set({ lastTestAt: new Date(), lastTestOk: res.ok, lastTestMessage: (res.ok ? res.message : res.error).slice(0, 300) }).where(eq(schema.embeddingModels.id, id));
    return res;
  } catch (e) { return fail(e); }
}

export async function activateEmbModel(id: number): Promise<R<{ pending: number }>> {
  try {
    await guard();
    const [m] = await db.select().from(schema.embeddingModels).where(eq(schema.embeddingModels.id, id));
    if (!m) return { ok: false, error: "Model bulunamadı" };
    if (m.kind !== "embed") return { ok: false, error: "Yalnız embedding modelleri aktif yapılabilir" };
    await ensureVectorIndex(m.id, m.dimensions);
    await db.update(schema.embeddingModels).set({ active: false }).where(and(eq(schema.embeddingModels.active, true), ne(schema.embeddingModels.id, id)));
    await db.update(schema.embeddingModels).set({ active: true }).where(eq(schema.embeddingModels.id, id));
    await reembedAll(id);
    return { ok: true, pending: await pendingEmbeddingJobs() };
  } catch (e) { return fail(e); }
}

export async function embeddingProgress(): Promise<R<{ pending: number }>> {
  try { await guard(); return { ok: true, pending: await pendingEmbeddingJobs() }; } catch (e) { return fail(e); }
}

// ───────── Web arama ─────────
const searchInput = z.object({
  id: z.number().int().optional(),
  kind: z.enum(SEARCH_KINDS),
  apiKey: z.string().trim().optional(),
  baseUrl: z.string().trim().optional(),
  active: z.boolean(),
});

export async function saveSearchProvider(input: z.input<typeof searchInput>): Promise<R<{ id: number }>> {
  try {
    await guard();
    const v = searchInput.parse(input);
    const meta = SEARCH_PROVIDERS[v.kind];
    const baseUrl = meta.needsUrl ? v.baseUrl || "" : null;
    if (meta.needsUrl && !/^https?:\/\/[^\s]+$/i.test(baseUrl ?? "")) return { ok: false, error: "Geçerli bir adres girin (https://…)" };
    if (v.id) {
      const [p] = await db.select().from(schema.searchProviders).where(eq(schema.searchProviders.id, v.id)).limit(1);
      if (!p) return { ok: false, error: "Sağlayıcı bulunamadı" };
      const set: Partial<typeof schema.searchProviders.$inferInsert> = { kind: v.kind, active: v.active, baseUrl };
      if (v.apiKey) set.apiKeyEnc = encrypt(v.apiKey);
      else if (p.kind !== v.kind) set.apiKeyEnc = null;
      if (meta.needsKey && !set.apiKeyEnc && !(p.kind === v.kind && p.apiKeyEnc)) return { ok: false, error: "API anahtarı gerekli" };
      await db.update(schema.searchProviders).set(set).where(eq(schema.searchProviders.id, v.id));
      return { ok: true, id: v.id };
    }
    if (meta.needsKey && !v.apiKey) return { ok: false, error: "API anahtarı gerekli" };
    const all = await db.select({ priority: schema.searchProviders.priority }).from(schema.searchProviders);
    const priority = all.reduce((m, r) => Math.max(m, r.priority + 1), 0);
    const [row] = await db.insert(schema.searchProviders)
      .values({ kind: v.kind, active: v.active, baseUrl, priority, apiKeyEnc: v.apiKey ? encrypt(v.apiKey) : null })
      .returning({ id: schema.searchProviders.id });
    return { ok: true, id: row.id };
  } catch (e) { return fail(e); }
}

export async function deleteSearchProvider(id: number): Promise<R> {
  try {
    await guard();
    await db.delete(schema.searchProviders).where(eq(schema.searchProviders.id, id));
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Sırayı kaydeder: ids listesindeki sıra = deneme önceliği. */
export async function reorderSearchProviders(ids: number[]): Promise<R> {
  try {
    await guard();
    const v = z.array(z.number().int()).max(50).parse(ids);
    await db.transaction(async (tx) => {
      for (const [i, id] of v.entries()) await tx.update(schema.searchProviders).set({ priority: i }).where(eq(schema.searchProviders.id, id));
    });
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function testSearch(input: { id?: number; kind: string; apiKey?: string; baseUrl?: string }): Promise<R<{ count: number; ms: number; sample?: string }>> {
  try {
    await guard();
    const kind = z.enum(SEARCH_KINDS).parse(input.kind);
    let key = input.apiKey?.trim() ?? "";
    if (!key && input.id) {
      const [p] = await db.select().from(schema.searchProviders).where(eq(schema.searchProviders.id, input.id)).limit(1);
      if (p?.apiKeyEnc && p.kind === kind) key = decrypt(p.apiKeyEnc);
    }
    if (SEARCH_PROVIDERS[kind].needsKey && !key) return { ok: false, error: "API anahtarı gerekli" };
    const t0 = Date.now();
    const r = await searchWith({ kind, key, baseUrl: input.baseUrl?.trim() || null }, "ORA-12541 TNS no listener", 3);
    return { ok: true, count: r.length, ms: Date.now() - t0, sample: r[0]?.title };
  } catch (e) { return fail(e); }
}

export async function testFetch(url: string): Promise<R<{ title: string; chars: number; via: string; ms: number }>> {
  try {
    await guard();
    const t0 = Date.now();
    const p = await fetchPage(z.string().url().parse(url.trim()), 4000);
    return { ok: true, title: p.title, chars: p.text.length, via: p.via, ms: Date.now() - t0 };
  } catch (e) { return fail(e); }
}

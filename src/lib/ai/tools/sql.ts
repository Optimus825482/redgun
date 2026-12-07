import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { guardSql } from "@/lib/karmed/sql-guard";
import { validateSqlIdentifiers } from "@/lib/karmed/schema";
import { getSqlTemplates } from "@/lib/karmed/sql-library";
import { maskPII } from "@/lib/security/pii";
import { parseResultTable } from "@/lib/karmed/result-parse";
import type { SqlCardOutput } from "@/lib/ai/contracts";
import type { AppSettings } from "@/lib/settings";

type Priv = "dba" | "catalog" | "hbys" | "unknown";
const CATEGORIES = ["locks", "slow", "tablespace", "stats", "size", "waits", "sessions"] as const;

export const sqlLibraryTool = (settings: AppSettings) => tool({
  description: "Hazır, denenmiş Oracle teşhis sorguları (kilit, yavaşlık, tablespace, istatistik, boyut, bekleme, oturum). Yetki seviyesine uygun şablonlar döner. Genel veritabanı sorunlarında generate_sql yerine önce bunu kullan.",
  inputSchema: z.object({
    category: z.enum(CATEGORIES).describe("locks=kilit, slow=yavaş sorgu, tablespace, stats=istatistik, size=boyut, waits=bekleme, sessions=oturum"),
  }),
  execute: async ({ category }): Promise<SqlCardOutput[]> =>
    getSqlTemplates(category, settings.dbPrivilege as Priv).map((t) => ({
      title: t.title, sql: t.sql, explanation: t.explanation, expect: t.expect, ok: true,
      warnings: t.requires ? [`Gerekli yetki: ${String(t.requires)}`] : [],
    })),
});

export const generateSqlTool = (settings: AppSettings) => tool({
  description: `Tamer'in çalıştıracağı bir SELECT sorgusunu güvenlik ve şema denetiminden geçirip SQL kartı olarak gösterir. SQL'i yanıt metnine yazma; her zaman bu aracı kullan. Oracle ${settings.oracleVersion}, şema sahibi ${settings.schemaOwner}. Tablo/kolon adlarını önce schema_lookup ile doğrula.`,
  inputSchema: z.object({
    title: z.string().describe("Kısa başlık"),
    sql: z.string().describe("Yalnızca SELECT/WITH sorgusu"),
    explanation: z.string().describe("Sorgu ne yapar (Türkçe)"),
    expect: z.string().describe("Tamer sonuçta ne görmeyi beklemeli"),
  }),
  execute: async (input): Promise<SqlCardOutput & { hint?: string }> => {
    const g = guardSql(input.sql, { oracleVersion: settings.oracleVersion === "12c+" ? "12c+" : "11g", rowLimit: 200 });
    if (!g.ok) {
      return { ...input, ok: false, warnings: g.errors, hint: "Sorgu reddedildi. Yalnızca tek bir SELECT/WITH sorgusu üretip tekrar dene." };
    }
    const warnings = [...g.warnings];
    let hint: string | undefined;
    try {
      const v = await validateSqlIdentifiers(g.sql);
      for (const t of v.unknownTables) warnings.push(`TABLO katalogda yok: ${t}`);
      for (const c of v.unknownColumns) warnings.push(`KOLON katalogda yok: ${c}`);
      if (v.unknownTables.length || v.unknownColumns.length) {
        hint = "Katalogda olmayan ad var. schema_lookup ile doğru adları bulup generate_sql'i düzeltilmiş sorguyla tekrar çağır; düzeltemiyorsan Tamer'e açıkça belirt.";
      }
    } catch (e) {
      warnings.push(`Şema doğrulaması yapılamadı: ${e instanceof Error ? e.message : String(e)}`);
    }
    return { title: input.title, sql: g.sql, explanation: input.explanation, expect: input.expect, warnings, ok: true, ...(hint ? { hint } : {}) };
  },
});

export const analyzeResultTool = tool({
  description: "Tamer'in yapıştırdığı sorgu sonucunu (metin tablo, CSV, JSON) KVKK maskelemesinden geçirip yapılandırır. Sonucu yorumlamadan önce bunu kullan; maskelenen veriyi asla açmaya çalışma.",
  inputSchema: z.object({ raw: z.string().describe("Yapıştırılan ham sonuç") }),
  execute: async ({ raw }) => {
    const m = maskPII(raw);
    const p = parseResultTable(m.text);
    const MAX = 60;
    return {
      format: p.format, columns: p.columns, rowCount: p.rows.length, rows: p.rows.slice(0, MAX),
      truncated: p.truncated || p.rows.length > MAX,
      masked: m.replacements, maskedKinds: m.kinds,
      note: m.replacements ? `${m.replacements} kişisel veri maskelendi; yanıtta tekrarlama.` : "Maskelenecek kişisel veri bulunmadı.",
    };
  },
});

import { describe, expect, it } from "vitest";
import { getSqlTemplates, SQL_CATEGORIES } from "./sql-library";
import { guardSql } from "./sql-guard";

describe("sql-library", () => {
  for (const c of SQL_CATEGORIES) {
    it(`${c}: tüm şablonlar guardSql'den değişmeden geçer (11g, sınır mevcut)`, () => {
      const list = getSqlTemplates(c, "dba");
      expect(list.length).toBeGreaterThan(0);
      for (const t of list) {
        const r = guardSql(t.sql, { oracleVersion: "11g" });
        expect(r.errors, t.title).toEqual([]);
        expect(r.ok).toBe(true);
        expect(r.sql, t.title).toBe(t.sql.trim());
        expect(t.sql).not.toMatch(/FETCH FIRST|:owner/i);
      }
    });
  }
  it("hbys yetkisinde yalnız 'any' şablonlar (varsa)", () => {
    expect(getSqlTemplates("stats", "hbys").every((t) => t.requires === "any")).toBe(true);
    expect(getSqlTemplates("size", "hbys").every((t) => t.requires === "any")).toBe(true);
  });
  it("hbys yetkisinde uygun şablon yoksa yine de liste döner", () => {
    expect(getSqlTemplates("locks", "hbys").length).toBeGreaterThan(0);
  });
});

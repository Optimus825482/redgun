import { describe, expect, it } from "vitest";
import { guardSql, tokenizeSql } from "./sql-guard";

const g11 = (s: string, rowLimit?: number) => guardSql(s, { oracleVersion: "11g", rowLimit });
const g12 = (s: string, rowLimit?: number) => guardSql(s, { oracleVersion: "12c+", rowLimit });

describe("guardSql — izin verilenler", () => {
  it("basit SELECT'e 11g ROWNUM sınırı ekler", () => {
    const r = g11("SELECT * FROM HBYS.HASTA");
    expect(r.ok).toBe(true);
    expect(r.sql).toBe("SELECT * FROM (\nSELECT * FROM HBYS.HASTA\n) WHERE ROWNUM <= 100");
    expect(r.warnings.join()).toMatch(/Satır sınırı/);
  });
  it("12c+ için FETCH FIRST ekler, özel limit", () => {
    const r = g12("select a from t", 25);
    expect(r.ok).toBe(true);
    expect(r.sql).toBe("select a from t\nFETCH FIRST 25 ROWS ONLY");
  });
  it("WITH sorgusu kabul edilir", () => {
    expect(g11("WITH x AS (SELECT 1 a FROM dual) SELECT * FROM x").ok).toBe(true);
  });
  it("parantezle başlayan SELECT kabul edilir", () => {
    expect(g11("(SELECT 1 FROM dual)").ok).toBe(true);
  });
  it("sondaki tek ; temizlenir", () => {
    const r = g11("SELECT 1 FROM dual;  ");
    expect(r.ok).toBe(true);
    expect(r.sql).not.toContain(";");
  });
  it("sondaki ; sonrası yorum temizlenir", () => {
    const r = g11("SELECT 1 FROM dual; -- bitti");
    expect(r.ok).toBe(true);
    expect(r.sql).not.toContain(";");
  });
  it("mevcut ROWNUM sınırı varsa eklemez", () => {
    const s = "SELECT * FROM t WHERE ROWNUM <= 10";
    const r = g11(s);
    expect(r.sql).toBe(s);
    expect(r.warnings).toHaveLength(0);
  });
  it("mevcut FETCH FIRST varsa eklemez", () => {
    const s = "SELECT * FROM t ORDER BY a FETCH FIRST 5 ROWS ONLY";
    expect(g12(s).sql).toBe(s);
  });
  it("yalnızca alt sorgudaki ROWNUM dış sorguyu sınırlamaz → sarar", () => {
    const r = g11("SELECT * FROM a JOIN (SELECT * FROM b WHERE ROWNUM < 5) x ON 1=1");
    expect(r.sql).toMatch(/WHERE ROWNUM <= 100$/);
  });
  it("string ve yorum içindeki yasaklı kelimeler sorun değil", () => {
    const r = g11("SELECT 'DELETE FROM x; DROP TABLE y' AS s /* UPDATE */ FROM dual -- INSERT\n");
    expect(r.ok).toBe(true);
    expect(r.errors).toHaveLength(0);
  });
  it("kolon adındaki yasaklı alt dize sorun değil (UPDATED_AT, LAST_DELETE)", () => {
    expect(g11("SELECT updated_at, last_delete, krmdlastupdate FROM t").ok).toBe(true);
  });
  it("q-quote literal'i doğru işlenir", () => {
    expect(g11("SELECT q'[it's; DROP]' FROM dual").ok).toBe(true);
  });
  it("tırnaklı tanımlayıcı içinde kaçış", () => {
    expect(g11('SELECT "DELETE" FROM t').ok).toBe(true);
  });
});

describe("guardSql — reddedilenler", () => {
  const bad = [
    "INSERT INTO t VALUES (1)",
    "UPDATE t SET a=1",
    "DELETE FROM t",
    "MERGE INTO t USING s ON (1=1) WHEN MATCHED THEN UPDATE SET a=1",
    "DROP TABLE t",
    "ALTER SYSTEM KILL SESSION '1,2'",
    "TRUNCATE TABLE t",
    "CREATE TABLE t (a number)",
    "GRANT SELECT ON t TO u",
    "REVOKE SELECT ON t FROM u",
    "COMMIT",
    "ROLLBACK",
    "EXECUTE dbms_stats.gather_table_stats('HBYS','T')",
    "EXEC p",
    "BEGIN NULL; END;",
    "DECLARE x number; BEGIN NULL; END;",
    "CALL p()",
    "LOCK TABLE t IN EXCLUSIVE MODE",
  ];
  for (const s of bad) it(`reddeder: ${s.slice(0, 30)}`, () => expect(g11(s).ok).toBe(false));

  it("FOR UPDATE yasak", () => {
    const r = g11("SELECT * FROM t FOR UPDATE NOWAIT");
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/FOR UPDATE/);
  });
  it("çoklu statement yasak", () => {
    const r = g11("SELECT 1 FROM dual; SELECT 2 FROM dual");
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/Birden fazla/);
  });
  it("SELECT ardından DML yasak", () => {
    expect(g11("SELECT 1 FROM dual; DELETE FROM t").ok).toBe(false);
  });
  it("WITH içinde DML (12c WITH FUNCTION/INSERT) yasak", () => {
    expect(g11("WITH x AS (SELECT 1 FROM dual) INSERT INTO t SELECT * FROM x").ok).toBe(false);
  });
  it("boş sorgu", () => {
    expect(g11("  -- sadece yorum").ok).toBe(false);
  });
  it("kapanmamış string", () => {
    expect(g11("SELECT 'abc FROM dual").ok).toBe(false);
  });
  it("yorumla gizlenmiş başlangıç yine kontrol edilir", () => {
    expect(g11("/* select */ DELETE FROM t").ok).toBe(false);
  });
});

describe("tokenizeSql", () => {
  it("yorumları atar, stringleri tek token yapar", () => {
    const { tokens } = tokenizeSql("SELECT 'a''b' -- x\n FROM t /* y */");
    expect(tokens.map((t) => t.value)).toEqual(["SELECT", "'a''b'", "FROM", "t"]);
  });
});

import { describe, expect, it } from "vitest";
import { extractSqlIdentifiers as x } from "./sql-identifiers";

describe("extractSqlIdentifiers", () => {
  it("alias çözümleme ve nitelikli kolonlar", () => {
    const r = x(`SELECT a.SIRA_NO, b.AMELIYAT_NO, a.PROTOKOL_NO tarih
      FROM HBYS.AMELIYAT_LISTESI a JOIN AMELIYAT_AYRINTI b ON b.AMELIYAT_NO = a.SIRA_NO
      WHERE a.AMELIYAT_TARIHI > SYSDATE - 1`);
    expect(r.tables).toEqual([{ owner: "HBYS", name: "AMELIYAT_LISTESI" }, { owner: null, name: "AMELIYAT_AYRINTI" }]);
    expect(r.qualifiedColumns).toContainEqual({ owner: "HBYS", table: "AMELIYAT_LISTESI", column: "AMELIYAT_TARIHI" });
    expect(r.qualifiedColumns).toContainEqual({ owner: null, table: "AMELIYAT_AYRINTI", column: "AMELIYAT_NO" });
    expect(r.bareColumns).toEqual([]);
  });
  it("çıplak kolonlar, fonksiyon ve anahtar kelimeler hariç", () => {
    const r = x("SELECT PROTOKOL_NO, COUNT(*) adet, NVL(SERVIS, 0) AS srv FROM HASTA_KAYIT WHERE ROWNUM <= 10 AND TARIH > TO_DATE('01.01.2024','DD.MM.YYYY') GROUP BY PROTOKOL_NO ORDER BY adet DESC");
    expect(r.tables).toEqual([{ owner: null, name: "HASTA_KAYIT" }]);
    expect(r.bareColumns.sort()).toEqual(["PROTOKOL_NO", "SERVIS", "TARIH"]);
  });
  it("sistem görünümleri ve dual yok sayılır", () => {
    const r = x("SELECT s.sid, s.username FROM v$session s JOIN dba_objects o ON 1=1, dual WHERE s.status='ACTIVE'");
    expect(r.tables).toEqual([]);
    expect(r.qualifiedColumns).toEqual([]);
    expect(r.bareColumns).toEqual([]);
  });
  it("virgüllü FROM listesi", () => {
    const r = x("SELECT a.X, b.Y FROM T1 a, HBYS.T2 b WHERE a.ID = b.ID");
    expect(r.tables.map((t) => t.name)).toEqual(["T1", "T2"]);
    expect(r.qualifiedColumns.map((c) => `${c.table}.${c.column}`).sort()).toEqual(["T1.ID", "T1.X", "T2.ID", "T2.Y"]);
  });
  it("CTE ve alt sorgu: tablolar bulunur, çıplak kolon kontrolü kapanır", () => {
    const r = x("WITH son AS (SELECT * FROM YATAN_HASTA WHERE CIKIS_TARIHI IS NULL) SELECT k.AD, son.SERVIS FROM son JOIN (SELECT ID FROM SERVISLER) s ON s.ID = son.SERVIS JOIN KIMLIK k ON k.ID = son.HASTA");
    expect(r.tables.map((t) => t.name).sort()).toEqual(["KIMLIK", "SERVISLER", "YATAN_HASTA"]);
    expect(r.qualifiedColumns).toEqual([{ owner: null, table: "KIMLIK", column: "AD" }, { owner: null, table: "KIMLIK", column: "ID" }]);
    expect(r.bareColumns).toEqual([]);
  });
  it("EXTRACT(YEAR FROM ...) tablo sanılmaz; sequence/paket atlanır", () => {
    const r = x("SELECT EXTRACT(YEAR FROM t.TARIH), SEQ_X.NEXTVAL, pkg.fn(1) FROM ISLEM t");
    expect(r.tables).toEqual([{ owner: null, name: "ISLEM" }]);
    expect(r.qualifiedColumns).toEqual([{ owner: null, table: "ISLEM", column: "TARIH" }]);
  });
  it("string içerikleri ve tırnaklı tanımlayıcılar", () => {
    const r = x(`SELECT "ADI" FROM "HBYS"."KIMLIK" WHERE SOYADI = 'FROM X'`);
    expect(r.tables).toEqual([{ owner: "HBYS", name: "KIMLIK" }]);
    expect(r.bareColumns.sort()).toEqual(["ADI", "SOYADI"]);
  });
  it("IN alt sorgusu", () => {
    const r = x("SELECT A FROM T1 WHERE B IN (SELECT C FROM T2)");
    expect(r.tables.map((t) => t.name)).toEqual(["T1", "T2"]);
  });
});

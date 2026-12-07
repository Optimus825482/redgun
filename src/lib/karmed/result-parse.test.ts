import { describe, expect, it } from "vitest";
import { parseResultTable } from "./result-parse";

describe("parseResultTable", () => {
  it("SQL Developer metin çıktısı", () => {
    const raw = [
      "SID  USERNAME   MACHINE",
      "---- ---------- --------------------",
      "  12 HBYS       PC-ACIL 01",
      "  45            SRV1",
      "",
      "2 rows selected.",
    ].join("\n");
    const r = parseResultTable(raw);
    expect(r.format).toBe("text_table");
    expect(r.columns).toEqual(["SID", "USERNAME", "MACHINE"]);
    expect(r.rows).toEqual([["12", "HBYS", "PC-ACIL 01"], ["45", "", "SRV1"]]);
    expect(r.truncated).toBe(false);
  });
  it("TSV", () => {
    const r = parseResultTable("A\tB\n1\t2\n3\t4\n");
    expect(r).toEqual({ format: "tsv", columns: ["A", "B"], rows: [["1", "2"], ["3", "4"]], truncated: false });
  });
  it("CSV tırnaklı alanlar ve ; ayraç", () => {
    expect(parseResultTable('AD,NOT\n"Ali, Veli","dedi ""merhaba"""').rows).toEqual([["Ali, Veli", 'dedi "merhaba"']]);
    const r = parseResultTable("A;B\n1,5;2");
    expect(r.format).toBe("csv");
    expect(r.rows).toEqual([["1,5", "2"]]);
  });
  it("JSON nesne dizisi ve dizi-dizisi", () => {
    const r = parseResultTable('[{"A":1,"B":null},{"A":2,"C":"x"}]');
    expect(r.format).toBe("json");
    expect(r.columns).toEqual(["A", "B", "C"]);
    expect(r.rows).toEqual([["1", "", ""], ["2", "", "x"]]);
    expect(parseResultTable('[["A","B"],[1,2]]').rows).toEqual([["1", "2"]]);
    expect(parseResultTable('{"items":[{"X":1}]}').columns).toEqual(["X"]);
  });
  it("200 satırda kırpar", () => {
    const raw = "N\tM\n" + Array.from({ length: 250 }, (_, i) => `${i}\tx`).join("\n");
    const r = parseResultTable(raw);
    expect(r.rows).toHaveLength(200);
    expect(r.truncated).toBe(true);
  });
  it("tanınmayan metin", () => {
    const r = parseResultTable("ORA-00942: table or view does not exist");
    expect(r.format).toBe("unknown");
    expect(r.rows).toEqual([["ORA-00942: table or view does not exist"]]);
  });
});

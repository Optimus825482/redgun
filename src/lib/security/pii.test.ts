import { describe, expect, it } from "vitest";
import { isValidTckn, maskPII } from "./pii";

// Geçerli örnek TCKN (checksum doğru): 10000000146
describe("maskPII", () => {
  it("TCKN checksum doğrulaması", () => {
    expect(isValidTckn("10000000146")).toBe(true);
    expect(isValidTckn("12345678901")).toBe(false);
    expect(isValidTckn("01234567890")).toBe(false);
  });
  it("geçerli TCKN maskelenir, geçersiz 11 hane kalır", () => {
    const r = maskPII("Hasta TC: 10000000146, kayıt no 12345678901");
    expect(r.text).toBe("Hasta TC: [TCKN], kayıt no 12345678901");
    expect(r.kinds.tckn).toBe(1);
  });
  it("telefon formatları", () => {
    const r = maskPII("Ara: 0532 123 45 67 / +90 532 123 4567 / (0312) 555-12-34 / 05321234567");
    expect(r.text).toBe("Ara: [TEL] / [TEL] / [TEL] / [TEL]");
    expect(r.kinds.tel).toBe(4);
  });
  it("sıradan sayıları telefon sanmaz", () => {
    const r = maskPII("SIRA_NO 3123456789 ve tutar 1250000 ve ORA-01653");
    expect(r.replacements).toBe(0);
  });
  it("e-posta ve IBAN", () => {
    const r = maskPII("mail: ali.veli@hastane.gov.tr IBAN: TR33 0006 1005 1978 6457 8413 26 ve TR330006100519786457841326");
    expect(r.text).toBe("mail: [EPOSTA] IBAN: [IBAN] ve [IBAN]");
    expect(r.kinds).toEqual({ eposta: 1, iban: 2 });
  });
  it("SQL Developer metin tablosunda AD/SOYAD/ADRES/PROTOKOL sütunları", () => {
    const raw = [
      "PROTOKOL_NO HASTA_ADI  SOYADI     SERVIS_ADI   ADRES",
      "----------- ---------- ---------- ------------ --------------------",
      "123456      Ahmet      Yılmaz     Dahiliye     Atatürk Cad. No:5",
      "123457      Ayşe       Kaya       Kardiyoloji  Cumhuriyet Mah.",
      "",
      "2 rows selected.",
    ].join("\n");
    const r = maskPII(raw);
    expect(r.text).not.toMatch(/Ahmet|Yılmaz|Ayşe|Kaya|Atatürk|Cumhuriyet|123456 /);
    expect(r.text).toContain("Dahiliye");
    expect(r.text).toContain("Kardiyoloji");
    expect(r.text).toMatch(/P-[0-9a-f]{6}/);
    expect(r.kinds.ad).toBe(4);
    expect(r.kinds.adres).toBe(2);
    expect(r.kinds.protokol).toBe(2);
  });
  it("protokol hash'i sabittir", () => {
    const a = maskPII("PROTOKOL_NO\tAD\n555\tAli").text;
    const b = maskPII("PROTOKOL_NO\tAD\n555\tVeli").text;
    expect(a.split("\n")[1].split("\t")[0]).toBe(b.split("\n")[1].split("\t")[0]);
  });
  it("TSV / CSV / markdown tablolar", () => {
    expect(maskPII("ADI_SOYADI\tYAS\nMehmet Can\t45").text).toBe("ADI_SOYADI\tYAS\n[AD]\t45");
    expect(maskPII("Ad Soyad;Servis\nZeynep Ak;Acil").text).toBe("Ad Soyad;Servis\n[AD];Acil");
    expect(maskPII("| HASTA_ADI | YAS |\n|---|---|\n| Ali | 3 |").text).toBe("| HASTA_ADI | YAS |\n|---|---|\n| [AD] | 3 |");
  });
  it("hassas sütun yoksa tabloya dokunmaz", () => {
    const s = "SERVIS_ADI,YATAK\nDahiliye,12";
    expect(maskPII(s)).toEqual({ text: s, replacements: 0, kinds: {} });
  });
});

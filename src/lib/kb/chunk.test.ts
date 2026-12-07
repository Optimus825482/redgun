import { describe, expect, it } from "vitest";
import { chunkText, cleanText, isHeading } from "./chunk";

describe("chunk", () => {
  it("cleanText tablo hücre satırlarını birleştirir ve gürültüyü atar", () => {
    expect(cleanText(" -7 | \r\n Terminal | \r\n Açıklama | \r\n\r\n |\r\n \r\nMetin")).toBe("-7 | Terminal | Açıklama\n\nMetin");
  });
  it("başlık algılama", () => {
    expect(isHeading("1.2. Hasta ara(F2)")).toBe(true);
    expect(isHeading("ECZANE MODÜLÜ")).toBe(true);
    expect(isHeading("SELECT * FROM (")).toBe(false);
    expect(isHeading("Bu bir cümledir.")).toBe(false);
    expect(isHeading("ECZANE", true)).toBe(false);
    expect(isHeading("## Başlık", true)).toBe(true);
  });
  it("uzun metni ~hedef boyutta örtüşmeli parçalara böler, section en yakın başlık", () => {
    const para = (n: number) => `Paragraf ${n} ` + "kelime ".repeat(120);
    const text = ["# Giriş", para(1), para(2), "## Kurulum", ...Array.from({ length: 10 }, (_, i) => para(i + 3))].join("\n\n");
    const ch = chunkText(text, { target: 2000, overlap: 300 });
    expect(ch.length).toBeGreaterThan(3);
    expect(ch[0].section).toBe("Giriş");
    expect(ch[ch.length - 1].section).toBe("Kurulum");
    for (const c of ch) expect(c.content.length).toBeLessThanOrEqual(2000 + 900);
    // örtüşme: ardışık parçalar ortak metin paylaşır
    const a = ch[2].content.slice(-100);
    expect(ch[3].content.includes(a.slice(-50))).toBe(true);
    expect(ch.map((c) => c.ord)).toEqual(ch.map((_, i) => i));
  });
  it("boş metin parça üretmez", () => {
    expect(chunkText("  \n\n ")).toEqual([]);
  });
});

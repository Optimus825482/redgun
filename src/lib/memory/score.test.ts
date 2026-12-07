import { describe, expect, it } from "vitest";
import { decayScore, extractSourceTags, fillBudget, toOrTsQuery, uiMessageText } from "./score";

describe("decayScore", () => {
  const now = new Date("2026-12-07T00:00:00Z");
  it("bugünkü kayıt tam skor alır", () => expect(decayScore(1, now, now)).toBeCloseTo(1));
  it("180 gün önceki kayıt 0.7+0.3/e", () => {
    const d = new Date(now.getTime() - 180 * 86_400_000);
    expect(decayScore(1, d, now)).toBeCloseTo(0.7 + 0.3 * Math.exp(-1));
  });
  it("çok eski kayıt 0.7 tabanına iner, kaybolmaz", () => expect(decayScore(1, "2000-01-01", now)).toBeCloseTo(0.7, 3));
  it("eşit benzerlikte yeni kayıt öne geçer", () =>
    expect(decayScore(0.5, "2026-12-01", now)).toBeGreaterThan(decayScore(0.5, "2025-12-01", now)));
});

describe("toOrTsQuery", () => {
  it("kelimeleri OR ile birleştirir, özel karakterleri atar", () => expect(toOrTsQuery("Eczane stok'u kilitli!")).toBe("eczane | stok | kilitli"));
  it("boş sorguda null", () => expect(toOrTsQuery("  ! ")).toBeNull());
});

describe("extractSourceTags", () => {
  it("etiketleri ayıklar ve tekilleştirir", () => {
    const t = extractSourceTags("Bkz. [Arıza #12, 2026-11-12] ve [Şema: STOK_HAREKET] [KB: C4 Kılavuzu] [Hafıza] [C4] [Arıza #12]");
    expect(t.map((x) => x.ref)).toEqual(["incident:12", "schema:STOK_HAREKET", "kb:C4 Kılavuzu", "memory", "c4"]);
  });
});

describe("uiMessageText / fillBudget", () => {
  it("metin, dosya ve araç parçalarını düz metne çevirir", () => {
    const s = uiMessageText({ parts: [{ type: "text", text: "Merhaba" }, { type: "file", mediaType: "image/png", url: "data:", filename: "a.png" }] } as never);
    expect(s).toBe("Merhaba\n[ek: a.png]");
  });
  it("bütçeyi aşmaz, öncelik sırasını korur", () => expect(fillBudget(["aaaa", "bbbbbbbbbb", "cc"], 9)).toEqual(["aaaa", "cc"]));
});

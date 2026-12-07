import { describe, expect, it } from "vitest";
import { isDueOn, istanbulDateTimeToUtc, scheduleText, timeIstanbul, todayIstanbul } from "./schedule";

describe("schedule", () => {
  it("todayIstanbul gece yarısını aşan UTC'yi İstanbul gününe çevirir", () => {
    expect(todayIstanbul(new Date("2026-12-06T21:30:00Z"))).toBe("2026-12-07");
    expect(timeIstanbul(new Date("2026-12-06T21:30:00Z"))).toBe("00:30");
  });
  it("isDueOn", () => {
    expect(isDueOn({ type: "daily" }, "2026-12-07")).toBe(true);
    expect(isDueOn({ type: "weekly", days: [1] }, "2026-12-07")).toBe(true); // Pazartesi
    expect(isDueOn({ type: "weekly", days: [7] }, "2026-12-13")).toBe(true); // Pazar
    expect(isDueOn({ type: "weekly", days: [2, 3] }, "2026-12-07")).toBe(false);
    expect(isDueOn({ type: "monthly", day: 31 }, "2026-02-28")).toBe(true);
    expect(isDueOn({ type: "monthly", day: 31 }, "2026-02-27")).toBe(false);
    expect(isDueOn({ type: "monthly", day: 15 }, "2026-03-15")).toBe(true);
    expect(isDueOn({ type: "once", date: "2026-12-12" }, "2026-12-12")).toBe(true);
    expect(isDueOn({ type: "once", date: "2026-12-12" }, "2026-12-13")).toBe(false);
  });
  it("scheduleText", () => {
    expect(scheduleText({ type: "daily" }, "08:30")).toBe("Her gün 08:30");
    expect(scheduleText({ type: "weekly", days: [3, 1] })).toBe("Her Pazartesi, Çarşamba");
    expect(scheduleText({ type: "monthly", day: 1 }, "09:00")).toBe("Her ayın 1'i 09:00");
    expect(scheduleText({ type: "once", date: "2026-12-12" })).toBe("Tek sefer: 12 Aralık 2026");
  });
  it("istanbulDateTimeToUtc", () => {
    expect(istanbulDateTimeToUtc("2026-12-07", "11:42").toISOString()).toBe("2026-12-07T08:42:00.000Z");
  });
});

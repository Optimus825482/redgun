// Saf zamanlama yardımcıları. Tüm tarih/saat yorumu Europe/Istanbul (UTC+3, DST yok).
import type { RoutineSchedule } from "@/lib/ai/contracts";

const DAYS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

const pad = (n: number) => String(n).padStart(2, "0");

/** Europe/Istanbul'a göre 'YYYY-MM-DD'. */
export function todayIstanbul(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Europe/Istanbul'a göre 'HH:MM'. */
export function timeIstanbul(now: Date = new Date()): string {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  return p;
}

const parseDate = (d: string) => { const [y, m, day] = d.split("-").map(Number); return { y, m, day }; };

/** 1=Pzt..7=Paz */
function isoWeekday(dateStr: string): number {
  const { y, m, day } = parseDate(dateStr);
  const w = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
  return w === 0 ? 7 : w;
}
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function isDueOn(schedule: RoutineSchedule, dateStr: string): boolean {
  switch (schedule.type) {
    case "daily": return true;
    case "weekly": return schedule.days.includes(isoWeekday(dateStr));
    case "monthly": {
      const { y, m, day } = parseDate(dateStr);
      return day === Math.min(schedule.day, daysInMonth(y, m));
    }
    case "once": return schedule.date === dateStr;
  }
}

export function scheduleText(schedule: RoutineSchedule, time?: string | null): string {
  const t = time ? ` ${time}` : "";
  switch (schedule.type) {
    case "daily": return `Her gün${t}`;
    case "weekly": {
      const names = [...new Set(schedule.days)].sort((a, b) => a - b).map((d) => DAYS[d - 1]).filter(Boolean);
      return `Her ${names.join(", ")}${t}`;
    }
    case "monthly": return `Her ayın ${schedule.day}'${ordSuffix(schedule.day)}${t}`;
    case "once": {
      const { y, m, day } = parseDate(schedule.date);
      return `Tek sefer: ${day} ${MONTHS[m - 1]} ${y}${t}`;
    }
  }
}

// Türkçe iyelik/ek: 1'i, 2'si, 3'ü, 4'ü, 5'i, 6'sı, 7'si, 8'i, 9'u, 10'u, 20'si, 30'u, 31'i
function ordSuffix(n: number): string {
  const last: Record<number, string> = { 1: "i", 2: "si", 3: "ü", 4: "ü", 5: "i", 6: "sı", 7: "si", 8: "i", 9: "u", 0: "" };
  const tens: Record<number, string> = { 10: "u", 20: "si", 30: "u" };
  if (n % 10 === 0) return tens[n] ?? "u";
  return last[n % 10];
}

/** Europe/Istanbul 'YYYY-MM-DD' + 'HH:MM' → UTC Date (sabit +03:00). */
export function istanbulDateTimeToUtc(dateStr: string, hhmm: string): Date {
  return new Date(`${dateStr}T${hhmm}:00+03:00`);
}

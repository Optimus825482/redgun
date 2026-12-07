import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { ReminderItem, RoutineTaskItem, TodayRoutineItem } from "@/lib/ai/contracts";
import {
  cancelReminder, createReminder, createRoutine, getTodayRoutines, listPendingReminders, listRoutines, setRoutineRun,
} from "@/lib/routines/service";
import { istanbulDateTimeToUtc } from "@/lib/routines/schedule";
import { scheduleSchema, timeSchema } from "@/lib/routines/validation";

/** ISO 8601 (ofsetli) ya da ofsetsiz "YYYY-MM-DD HH:MM" / "YYYY-MM-DDTHH:MM" (İstanbul saati). */
function parseDueAt(s: string): Date {
  const v = s.trim();
  const m = v.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  const d = m ? istanbulDateTimeToUtc(m[1], m[2]) : new Date(v);
  if (Number.isNaN(d.getTime())) throw new Error("Geçersiz zaman biçimi; ISO 8601 veya 'YYYY-MM-DD HH:MM' (İstanbul saati) kullan.");
  return d;
}

export const setReminderTool = (conversationId: string) => tool({
  description: "Hatırlatıcı/alarm kurar. Tamer bir şeyi hatırlatmanı istediğinde veya senin takip etmen gereken bir iş olduğunda (ör. 'yarın sabah logları tekrar kontrol et') kullan; göreli zamanları şu anki İstanbul saatine göre mutlak zamana çevir.",
  inputSchema: z.object({
    title: z.string().min(1).describe("Kısa hatırlatma başlığı"),
    note: z.string().optional().describe("İsteğe bağlı ayrıntı"),
    dueAt: z.string().describe("ISO 8601 ya da 'YYYY-MM-DD HH:MM' (Europe/Istanbul) biçiminde mutlak zaman"),
  }),
  execute: async ({ title, note, dueAt }): Promise<ReminderItem> => {
    const d = parseDueAt(dueAt);
    if (d.getTime() < Date.now() - 60_000) throw new Error("Hatırlatma zamanı geçmişte olamaz; şu anki saate göre yeniden hesapla.");
    return createReminder({ title, note, dueAt: d, createdBy: "assistant", conversationId });
  },
});

export const listRemindersTool = tool({
  description: "Bekleyen (henüz çalmamış) hatırlatıcıları zamanına göre listeler.",
  inputSchema: z.object({}),
  execute: async (): Promise<ReminderItem[]> => listPendingReminders(),
});

export const cancelReminderTool = tool({
  description: "Bir hatırlatıcıyı iptal eder (list_reminders'tan gelen id ile).",
  inputSchema: z.object({ id: z.number().int() }),
  execute: async ({ id }): Promise<ReminderItem> => {
    const r = await cancelReminder(id);
    if (!r) throw new Error(`#${id} numaralı hatırlatıcı bulunamadı.`);
    return r;
  },
});

export const listRoutineTasksTool = tool({
  description: "Tamer'in tüm rutin görevlerini ve bugünkü durumlarını (bugün vadesi var mı, yapıldı/atlandı) listeler. Rutin görev sorularında kullan.",
  inputSchema: z.object({}),
  execute: async (): Promise<{ tasks: RoutineTaskItem[]; today: TodayRoutineItem[] }> => {
    const [tasks, today] = await Promise.all([listRoutines(), getTodayRoutines()]);
    return { tasks, today };
  },
});

export const createRoutineTaskTool = tool({
  description: "Tamer sohbette bir rutin görev tanımlamak istediğinde (ör. 'her sabah 08:30'da yedekleri kontrol et') görevi oluşturur. Haftalık günler: 1=Pazartesi..7=Pazar.",
  inputSchema: z.object({
    title: z.string().min(1),
    description: z.string().optional(),
    schedule: scheduleSchema.describe("daily | weekly {days} | monthly {day} | once {date: YYYY-MM-DD}"),
    time: timeSchema.optional().describe("HH:MM (İstanbul); verilirse o saatte alarm çalar"),
    remind: z.boolean().optional().describe("Saati gelince alarm (varsayılan true)"),
  }),
  execute: async (input): Promise<RoutineTaskItem> => createRoutine(input),
});

export const completeRoutineTaskTool = tool({
  description: "Bugünkü bir rutin görevi tamamlandı ('done') veya atlandı ('skipped') olarak işaretler.",
  inputSchema: z.object({ id: z.number().int(), status: z.enum(["done", "skipped"]) }),
  execute: async ({ id, status }): Promise<TodayRoutineItem> => {
    const r = await setRoutineRun(id, status);
    if (!r) throw new Error(`#${id} numaralı rutin görev bulunamadı.`);
    return r;
  },
});

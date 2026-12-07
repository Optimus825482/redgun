import "server-only";
import { and, asc, eq, gte, inArray, lte, lt, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import type { ReminderItem, RoutineSchedule, RoutineTaskItem, TodayRoutineItem } from "@/lib/ai/contracts";
import { sendPushToAll } from "@/lib/push";
import { isDueOn, istanbulDateTimeToUtc, scheduleText, timeIstanbul, todayIstanbul } from "./schedule";

const { reminders, routineTasks, routineTaskRuns } = schema;

// ───────── Hatırlatıcılar ─────────
const toReminder = (r: typeof reminders.$inferSelect): ReminderItem => ({
  id: r.id, title: r.title, note: r.note, dueAt: r.dueAt.toISOString(),
  createdBy: r.createdBy as ReminderItem["createdBy"], status: r.status as ReminderItem["status"], routineTaskId: r.routineTaskId,
});

export async function listReminders(status: "pending" | "all" = "pending"): Promise<ReminderItem[]> {
  const rows = await db.select().from(reminders)
    .where(status === "pending" ? inArray(reminders.status, ["pending", "fired"]) : undefined)
    .orderBy(asc(reminders.dueAt)).limit(500);
  return rows.map(toReminder);
}

/** Yalnızca 'pending' kayıtlar (asistan aracı için). */
export async function listPendingReminders(): Promise<ReminderItem[]> {
  const rows = await db.select().from(reminders).where(eq(reminders.status, "pending")).orderBy(asc(reminders.dueAt)).limit(200);
  return rows.map(toReminder);
}

export async function createReminder(v: { title: string; note?: string | null; dueAt: Date; createdBy: "user" | "assistant"; conversationId?: string | null }): Promise<ReminderItem> {
  const [r] = await db.insert(reminders).values({
    title: v.title, note: v.note ?? null, dueAt: v.dueAt, createdBy: v.createdBy, conversationId: v.conversationId ?? null,
  }).returning();
  return toReminder(r);
}

export async function updateReminder(id: number, v: { status?: "done" | "cancelled"; dueAt?: Date }): Promise<ReminderItem | null> {
  const set: Partial<typeof reminders.$inferInsert> = {};
  if (v.dueAt) { set.dueAt = v.dueAt; set.status = "pending"; set.firedAt = null; }
  if (v.status) set.status = v.status; // status açıkça verilmişse erteleme durumunu ezer
  if (!Object.keys(set).length) {
    const [r] = await db.select().from(reminders).where(eq(reminders.id, id));
    return r ? toReminder(r) : null;
  }
  const [r] = await db.update(reminders).set(set).where(eq(reminders.id, id)).returning();
  return r ? toReminder(r) : null;
}

export async function cancelReminder(id: number): Promise<ReminderItem | null> {
  return updateReminder(id, { status: "cancelled" });
}

/** Saati gelen rutin görevler için hatırlatıcı üretir; sonra zamanı gelen 'pending' kayıtları atomik olarak 'fired' yapıp döner. */
export async function getDueReminders(now: Date = new Date()): Promise<ReminderItem[]> {
  const today = todayIstanbul(now);
  const hhmm = timeIstanbul(now);
  const dayStart = istanbulDateTimeToUtc(today, "00:00");
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600_000);

  const tasks = await db.select().from(routineTasks)
    .where(and(eq(routineTasks.active, true), eq(routineTasks.remind, true), sql`${routineTasks.time} IS NOT NULL`));
  // Görev, bugünkü saatinden SONRA oluşturulduysa bugün için alarm üretme (geçmişe dönük alarm olmasın)
  const candidates = tasks.filter((t) => t.time! <= hhmm && isDueOn(t.schedule, today) && t.createdAt.getTime() <= istanbulDateTimeToUtc(today, t.time!).getTime());
  if (candidates.length) {
    const ids = candidates.map((t) => t.id);
    const [runs, existing] = await Promise.all([
      db.select({ taskId: routineTaskRuns.taskId }).from(routineTaskRuns)
        .where(and(inArray(routineTaskRuns.taskId, ids), eq(routineTaskRuns.forDate, today))),
      db.select({ taskId: reminders.routineTaskId }).from(reminders)
        .where(and(inArray(reminders.routineTaskId, ids), gte(reminders.dueAt, dayStart), lt(reminders.dueAt, dayEnd))),
    ]);
    const skip = new Set<number | null>([...runs.map((r) => r.taskId), ...existing.map((r) => r.taskId)]);
    const fresh = candidates.filter((t) => !skip.has(t.id));
    if (fresh.length) {
      await db.insert(reminders).values(fresh.map((t) => ({
        title: t.title, note: "Rutin görev", dueAt: istanbulDateTimeToUtc(today, t.time!), createdBy: "user", routineTaskId: t.id,
      })));
    }
  }

  const rows = await db.update(reminders).set({ status: "fired", firedAt: now })
    .where(and(eq(reminders.status, "pending"), lte(reminders.dueAt, now))).returning();
  const fired = rows.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime()).map(toReminder);
  // Web push: uygulama kapalı olsa da cihazlara bildirim (aynı tag ile istemci bildirimi üstüne yazar, çift olmaz)
  for (const r of fired) {
    try {
      const n = await sendPushToAll({ title: "⏰ Hatırlatıcı", body: r.note ? `${r.title} — ${r.note}` : r.title, tag: `reminder-${r.id}`, url: "/gorevler", reminderId: r.id });
      if (n > 0) await db.update(reminders).set({ pushedAt: new Date() }).where(eq(reminders.id, r.id));
    } catch (e) { console.error("[push] gönderilemedi", e instanceof Error ? e.message : e); }
  }
  return fired;
}

/** Sunucu döngüsü ve istemci yoklaması için ortak giriş: zamanı gelenleri ateşler (push dahil). */
export const dispatchDueReminders = getDueReminders;

/** Ateşlenmiş ama henüz onaylanmamış (Tamam/ertele yapılmamış) son 24 saatteki alarmlar. */
export async function getActiveAlarms(now: Date = new Date()): Promise<ReminderItem[]> {
  const rows = await db.select().from(reminders)
    .where(and(eq(reminders.status, "fired"), gte(reminders.firedAt, new Date(now.getTime() - 24 * 3600_000))))
    .orderBy(asc(reminders.dueAt));
  return rows.map(toReminder);
}

// ───────── Rutin görevler ─────────
const toTask = (t: typeof routineTasks.$inferSelect): RoutineTaskItem => ({
  id: t.id, title: t.title, description: t.description, schedule: t.schedule, time: t.time,
  remind: t.remind, active: t.active, scheduleText: scheduleText(t.schedule, t.time),
});

export async function listRoutines(): Promise<RoutineTaskItem[]> {
  const rows = await db.select().from(routineTasks).orderBy(asc(routineTasks.id));
  return rows.map(toTask);
}

export type RoutineInput = { title: string; description?: string | null; schedule: RoutineSchedule; time?: string | null; remind?: boolean; active?: boolean };

export async function createRoutine(v: RoutineInput): Promise<RoutineTaskItem> {
  const [t] = await db.insert(routineTasks).values({
    title: v.title, description: v.description ?? null, schedule: v.schedule, time: v.time ?? null,
    remind: v.remind ?? true, active: v.active ?? true,
  }).returning();
  return toTask(t);
}

export async function updateRoutine(id: number, v: Partial<RoutineInput>): Promise<RoutineTaskItem | null> {
  const set: Partial<typeof routineTasks.$inferInsert> = { updatedAt: new Date() };
  for (const k of ["title", "description", "schedule", "time", "remind", "active"] as const) {
    if (v[k] !== undefined) (set as Record<string, unknown>)[k] = v[k];
  }
  const [t] = await db.update(routineTasks).set(set).where(eq(routineTasks.id, id)).returning();
  return t ? toTask(t) : null;
}

export async function deleteRoutine(id: number): Promise<boolean> {
  const r = await db.delete(routineTasks).where(eq(routineTasks.id, id)).returning({ id: routineTasks.id });
  return r.length > 0;
}

const toToday = (t: typeof routineTasks.$inferSelect, forDate: string, run?: typeof routineTaskRuns.$inferSelect): TodayRoutineItem => ({
  ...toTask(t), forDate,
  runStatus: run ? (run.status as "done" | "skipped") : null,
  doneAt: run?.doneAt ? run.doneAt.toISOString() : null,
});

const byTime = (a: TodayRoutineItem, b: TodayRoutineItem) =>
  a.time === b.time ? a.id - b.id : a.time === null ? 1 : b.time === null ? -1 : a.time.localeCompare(b.time);

export async function getTodayRoutines(now: Date = new Date()): Promise<TodayRoutineItem[]> {
  const today = todayIstanbul(now);
  const tasks = (await db.select().from(routineTasks).where(eq(routineTasks.active, true))).filter((t) => isDueOn(t.schedule, today));
  if (!tasks.length) return [];
  const runs = await db.select().from(routineTaskRuns)
    .where(and(inArray(routineTaskRuns.taskId, tasks.map((t) => t.id)), eq(routineTaskRuns.forDate, today)));
  const map = new Map(runs.map((r) => [r.taskId, r]));
  return tasks.map((t) => toToday(t, today, map.get(t.id))).sort(byTime);
}

/** Görevi belirli bir gün için done/skipped/undo yapar. Görev yoksa null. */
export async function setRoutineRun(id: number, status: "done" | "skipped" | "undo", forDate?: string, note?: string | null): Promise<TodayRoutineItem | null> {
  const [t] = await db.select().from(routineTasks).where(eq(routineTasks.id, id));
  if (!t) return null;
  const date = forDate ?? todayIstanbul();
  if (status === "undo") {
    await db.delete(routineTaskRuns).where(and(eq(routineTaskRuns.taskId, id), eq(routineTaskRuns.forDate, date)));
    return toToday(t, date);
  }
  const [run] = await db.insert(routineTaskRuns).values({ taskId: id, forDate: date, status, note: note ?? null })
    .onConflictDoUpdate({ target: [routineTaskRuns.taskId, routineTaskRuns.forDate], set: { status, note: note ?? null, doneAt: new Date() } })
    .returning();
  return toToday(t, date, run);
}

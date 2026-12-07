import { z } from "zod";

export const scheduleSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("daily") }),
  z.object({ type: z.literal("weekly"), days: z.array(z.number().int().min(1).max(7)).min(1) }),
  z.object({ type: z.literal("monthly"), day: z.number().int().min(1).max(31) }),
  z.object({ type: z.literal("once"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
]);
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Saat HH:MM biçiminde olmalı");

export const routineCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(1000).nullish(),
  schedule: scheduleSchema,
  time: timeSchema.nullish(),
  remind: z.boolean().optional(),
});
export const routinePatchSchema = routineCreateSchema.partial().extend({ active: z.boolean().optional() });

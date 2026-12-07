import "server-only";
import { REMINDER_TOOL_NAMES, TOOL_NAMES } from "@/lib/ai/contracts";
import type { AppSettings } from "@/lib/settings";
import { errorCodeLookupTool, kbSearchTool, schemaLookupTool } from "./knowledge";
import { incidentSearchTool, memoryRecallTool, saveIncidentTool } from "./memory";
import { analyzeResultTool, generateSqlTool, sqlLibraryTool } from "./sql";
import {
  cancelReminderTool, completeRoutineTaskTool, createRoutineTaskTool, listRemindersTool, listRoutineTasksTool, setReminderTool,
} from "./reminders";
import { webFetchTool, webSearchTool } from "./web";

export function buildTools(ctx: { conversationId: string; settings: AppSettings }) {
  return {
    [TOOL_NAMES.kbSearch]: kbSearchTool,
    [TOOL_NAMES.memoryRecall]: memoryRecallTool(ctx.conversationId),
    [TOOL_NAMES.incidentSearch]: incidentSearchTool,
    [TOOL_NAMES.schemaLookup]: schemaLookupTool,
    [TOOL_NAMES.sqlLibrary]: sqlLibraryTool(ctx.settings),
    [TOOL_NAMES.generateSql]: generateSqlTool(ctx.settings),
    [TOOL_NAMES.analyzeResult]: analyzeResultTool,
    [TOOL_NAMES.errorCodeLookup]: errorCodeLookupTool,
    [TOOL_NAMES.webSearch]: webSearchTool,
    [TOOL_NAMES.webFetch]: webFetchTool,
    [TOOL_NAMES.saveIncident]: saveIncidentTool(ctx.conversationId),
    [REMINDER_TOOL_NAMES.setReminder]: setReminderTool(ctx.conversationId),
    [REMINDER_TOOL_NAMES.listReminders]: listRemindersTool,
    [REMINDER_TOOL_NAMES.cancelReminder]: cancelReminderTool,
    [REMINDER_TOOL_NAMES.listRoutineTasks]: listRoutineTasksTool,
    [REMINDER_TOOL_NAMES.createRoutineTask]: createRoutineTaskTool,
    [REMINDER_TOOL_NAMES.completeRoutineTask]: completeRoutineTaskTool,
  };
}
export type RedgunTools = ReturnType<typeof buildTools>;

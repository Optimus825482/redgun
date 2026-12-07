// Sohbet API'si ↔ arayüz sözleşmesi. Hem sunucu hem istemci içe aktarabilir (server-only YOK).
//
// POST /api/chat   body: { id: conversationId, messages: UIMessage[] }  → AI SDK UI message stream
//   - Yalnızca son kullanıcı mesajı sunucuda DB'ye yazılır; geçmiş DB'den okunur.
//   - Ekler: kullanıcı mesajında FileUIPart (görsel: data URL) ve metne gömülü belge metni.
// GET  /api/conversations[?arsiv=1]      → ConversationListItem[] (varsayılan arşivsizler; arsiv=1 yalnız arşivdekiler)
// GET  /api/conversations/[id]            → { conversation, messages: UIMessage[] }
// PATCH/DELETE /api/conversations/[id]     → başlık/pin güncelle; DELETE yalnızca arşivden gizlemez — silmez (hafıza kalıcı)
// POST /api/upload (multipart file)       → UploadResult
// POST /api/incidents/[id]/confirm        → taslak arıza kaydını onaylar (body: IncidentDraft düzeltilmiş alanlar)
// GET  /api/incidents?q=                  → IncidentListItem[]

export type SourceRef = {
  type: "kb" | "schema" | "incident" | "memory" | "web" | "c4";
  ref: string; // ör. "kb:12#3", "incident:42", URL
  title: string;
};

// Araç adları — arayüz tool part'larını bu adlarla özel bileşenle çizer (part.type === `tool-${name}`).
export const TOOL_NAMES = {
  kbSearch: "kb_search",
  memoryRecall: "memory_recall",
  incidentSearch: "incident_search",
  schemaLookup: "schema_lookup",
  sqlLibrary: "sql_library",
  generateSql: "generate_sql",
  analyzeResult: "analyze_result",
  errorCodeLookup: "error_code_lookup",
  webSearch: "web_search",
  webFetch: "web_fetch",
  saveIncident: "save_incident",
} as const;

// generate_sql / sql_library çıktısı → arayüzde SqlCard
export type SqlCardOutput = {
  title: string;
  sql: string; // güvenlik denetiminden geçmiş, satır sınırı eklenmiş
  explanation: string;
  expect: string; // "ne görmeyi beklersin"
  warnings: string[]; // ör. "KOLON katalogda yok: X", "DBA yetkisi gerekir"
  ok: boolean; // false → reddedildi (ör. DML)
};

// save_incident çıktısı → arayüzde IncidentDraftCard (Kaydet / Düzelt / Vazgeç)
export type IncidentDraft = {
  id: number; // draft olarak DB'de oluşturuldu
  title: string;
  symptom: string;
  module: string | null;
  errorCode: string | null;
  tables: string[];
  rootCause: string | null;
  resolution: string | null;
  outcome: "solved" | "partial" | "unsolved";
};

// incident_search / memory_recall öğesi
export type RecallHit = {
  kind: "incident" | "fact" | "procedure" | "message" | "summary";
  id: string;
  title: string;
  snippet: string;
  date: string; // ISO
  score: number;
};

export type WebResult = { title: string; url: string; snippet: string };
export type WebSearchOutput = { provider: string; results: WebResult[] };
export type WebFetchOutput = { url: string; title: string; text: string; truncated: boolean; via: "direct" | "jina" };

export type UploadResult = {
  id: number;
  filename: string;
  mime: string;
  kind: "image" | "document";
  text?: string; // belge ise çıkarılan metin (kısaltılmış olabilir)
  truncated?: boolean;
};

export type ConversationListItem = { id: string; title: string; updatedAt: string; pinned: boolean; archived: boolean };
export type IncidentListItem = IncidentDraft & { status: "draft" | "confirmed"; occurredAt: string };

// ───────── Hatırlatıcılar ve rutin görevler ─────────
// GET    /api/reminders?status=pending|all        → ReminderItem[] (dueAt artan)
// POST   /api/reminders  {title, note?, dueAt(ISO)} → ReminderItem (createdBy 'user')
// PATCH  /api/reminders/[id] {status?: 'done'|'cancelled', dueAt?} → ReminderItem   (erteleme = yeni dueAt + status 'pending')
// GET    /api/reminders/due                        → ReminderItem[]: zamanı gelmiş 'pending' kayıtlar; dönerken 'fired' işaretlenir.
//        Ayrıca bugünün saatli rutin görevleri için (remind=true, saati geçmiş, bugün için hatırlatıcı yoksa) hatırlatıcı üretip döndürür.
//        İstemci 30 sn'de bir yoklar → alarm (ses + bildirim + toast: Tamam / 10 dk ertele).
// GET    /api/routines                              → RoutineTaskItem[]
// POST   /api/routines {title, description?, schedule, time?, remind?} → RoutineTaskItem
// PATCH  /api/routines/[id] {...alanlar, active?}   → RoutineTaskItem      DELETE /api/routines/[id] → {ok:true}
// GET    /api/routines/today                       → TodayRoutineItem[] (bugün vadesi gelen aktif görevler + durum)
// POST   /api/routines/[id]/runs {forDate?(YYYY-MM-DD), status: 'done'|'skipped'|'undo', note?} → TodayRoutineItem
// Tarih/saat yorumu her zaman Europe/Istanbul.
export type RoutineSchedule =
  | { type: "daily" } | { type: "weekly"; days: number[] } | { type: "monthly"; day: number } | { type: "once"; date: string };

export type ReminderItem = {
  id: number; title: string; note: string | null; dueAt: string;
  createdBy: "user" | "assistant"; status: "pending" | "fired" | "done" | "cancelled"; routineTaskId: number | null;
};
export type RoutineTaskItem = {
  id: number; title: string; description: string | null; schedule: RoutineSchedule;
  time: string | null; remind: boolean; active: boolean; scheduleText: string; // ör. "Her gün 08:30", "Pzt, Çar, Cum"
};
export type TodayRoutineItem = RoutineTaskItem & { forDate: string; runStatus: "done" | "skipped" | null; doneAt: string | null };

// Asistan araçları (part.type === `tool-<ad>`)
export const REMINDER_TOOL_NAMES = {
  setReminder: "set_reminder",
  listReminders: "list_reminders",
  cancelReminder: "cancel_reminder",
  listRoutineTasks: "list_routine_tasks",
  createRoutineTask: "create_routine_task",
  completeRoutineTask: "complete_routine_task",
} as const;

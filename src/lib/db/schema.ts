// REDGUN veri modeli — tüm modüllerin ortak sözleşmesi.
// Kural: hafıza kayıtları silinmez; yalnızca işaretlenir (invalidated/archived).
import {
  pgTable, serial, integer, text, boolean, timestamp, jsonb, real, uniqueIndex, index,
  customType, varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// Boyutsuz pgvector kolonu (çoklu embedding modeli; model başına kısmi HNSW indeks)
export const vector = customType<{ data: number[]; driverData: string }>({
  dataType() { return "vector"; },
  toDriver(v) { return `[${v.join(",")}]`; },
  fromDriver(v) { return JSON.parse(v as string); },
});
const tsvector = customType<{ data: string }>({ dataType() { return "tsvector"; } });

const ts = (n: string) => timestamp(n, { withTimezone: true }).notNull().defaultNow();

// ───────── Ayarlar ─────────
export const appSettings = pgTable("app_settings", {
  id: integer("id").primaryKey().default(1), // tek satır
  assistantName: text("assistant_name").notNull().default(""), // boş = henüz isim verilmedi
  passwordHash: text("password_hash").notNull(),
  passwordIsDefault: boolean("password_is_default").notNull().default(true),
  sessionVersion: integer("session_version").notNull().default(1), // şifre değişince artar → diğer oturumlar düşer
  oracleVersion: text("oracle_version").notNull().default("11g"), // '11g' | '12c+'
  schemaOwner: text("schema_owner").notNull().default("HBYS"),
  dbPrivilege: text("db_privilege").notNull().default("unknown"), // 'dba'|'catalog'|'hbys'|'unknown'
  responseLength: text("response_length").notNull().default("normal"), // 'kisa'|'normal'|'detayli'
  userProfile: text("user_profile").notNull().default(""), // Tamer hakkında kalıcı bilgiler (her istekte bağlama eklenir)
  ttsEnabled: boolean("tts_enabled").notNull().default(false),
  ttsVoice: text("tts_voice"),
  sttMode: text("stt_mode").notNull().default("browser"), // 'browser'|'provider'
  vapidPublic: text("vapid_public"), // web push (ilk kullanımda otomatik üretilir)
  vapidPrivateEnc: text("vapid_private_enc"),
  updatedAt: ts("updated_at"),
});

export const soulVersions = pgTable("soul_versions", {
  id: serial("id").primaryKey(),
  content: text("content").notNull(),
  active: boolean("active").notNull().default(false),
  note: text("note"),
  createdAt: ts("created_at"),
});

export const llmProviders = pgTable("llm_providers", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(), // 'openai' (OpenAI-uyumlu) | 'anthropic'
  baseUrl: text("base_url").notNull(),
  apiKeyEnc: text("api_key_enc").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: ts("created_at"),
});

export const llmModels = pgTable("llm_models", {
  id: serial("id").primaryKey(),
  providerId: integer("provider_id").notNull().references(() => llmProviders.id, { onDelete: "cascade" }),
  modelName: text("model_name").notNull(),
  label: text("label"),
  capabilities: jsonb("capabilities").$type<{ vision?: boolean; tools?: boolean; stt?: boolean }>().notNull().default({}),
  contextWindow: integer("context_window"),
  lastTestAt: timestamp("last_test_at", { withTimezone: true }),
  lastTestOk: boolean("last_test_ok"),
  lastTestMessage: text("last_test_message"),
  createdAt: ts("created_at"),
});

// rol: 'chat' | 'vision' | 'fast' | 'fallback' | 'stt'
export const modelRoles = pgTable("model_roles", {
  role: text("role").primaryKey(),
  modelId: integer("model_id").references(() => llmModels.id, { onDelete: "set null" }),
});

export const embeddingProviders = pgTable("embedding_providers", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().default("Voyage AI"),
  kind: text("kind").notNull().default("voyage"), // 'voyage' | 'openai'
  baseUrl: text("base_url").notNull().default("https://api.voyageai.com/v1"),
  apiKeyEnc: text("api_key_enc").notNull(),
  createdAt: ts("created_at"),
});

export const embeddingModels = pgTable("embedding_models", {
  id: serial("id").primaryKey(),
  providerId: integer("provider_id").notNull().references(() => embeddingProviders.id, { onDelete: "cascade" }),
  modelName: text("model_name").notNull(), // ör. voyage-4-large
  dimensions: integer("dimensions").notNull().default(1024),
  kind: text("kind").notNull().default("embed"), // 'embed' | 'rerank'
  active: boolean("active").notNull().default(false), // yalnızca bir embed modeli aktif
  indexReady: boolean("index_ready").notNull().default(false),
  lastTestAt: timestamp("last_test_at", { withTimezone: true }),
  lastTestOk: boolean("last_test_ok"),
  lastTestMessage: text("last_test_message"),
  createdAt: ts("created_at"),
});

export const searchProviders = pgTable("search_providers", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(), // SearchKind: duckduckgo | searxng | tavily | brave | exa | serper | jina
  apiKeyEnc: text("api_key_enc"), // anahtarsız sağlayıcılarda (duckduckgo, searxng) boş
  baseUrl: text("base_url"), // searxng örnek adresi
  priority: integer("priority").notNull().default(0), // küçük olan önce denenir
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at"),
});

// ───────── Sohbet ve hafıza ─────────
export const conversations = pgTable("conversations", {
  id: text("id").primaryKey(), // nanoid/uuid (istemci üretir)
  title: text("title").notNull().default("Yeni sohbet"),
  summary: text("summary"),
  summarizedUpTo: integer("summarized_up_to").notNull().default(0), // L1→L2 özetlenen son mesaj sırası
  pinned: boolean("pinned").notNull().default(false),
  archivedAt: timestamp("archived_at", { withTimezone: true }), // dolu = arşivde (silinmez, hafızada kalır)
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
}, (t) => [index("conv_updated_idx").on(t.updatedAt)]);

// L0 arşiv: her mesaj, kalıcı. parts = AI SDK UIMessage parts (JSON)
export const messages = pgTable("messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  seq: integer("seq").notNull(),
  role: text("role").notNull(), // 'user' | 'assistant'
  parts: jsonb("parts").notNull(),
  text: text("text").notNull().default(""), // aranabilir düz metin
  sources: jsonb("sources").$type<Array<{ type: string; ref: string; title?: string }>>(),
  tsv: tsvector("tsv").generatedAlwaysAs(sql`to_tsvector('turkish', coalesce(text,''))`),
  createdAt: ts("created_at"),
}, (t) => [
  uniqueIndex("msg_conv_seq").on(t.conversationId, t.seq),
  index("msg_tsv_idx").using("gin", t.tsv),
]);

// L2 epizodik: arıza kayıtları
export const incidents = pgTable("incidents", {
  id: serial("id").primaryKey(),
  conversationId: text("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  symptom: text("symptom").notNull(),
  module: text("module"), // 'Eczane','LBYS','C4',...
  errorCode: text("error_code"),
  tables: jsonb("tables").$type<string[]>().notNull().default([]),
  rootCause: text("root_cause"),
  resolution: text("resolution"),
  sqls: jsonb("sqls").$type<Array<{ title?: string; sql: string }>>().notNull().default([]),
  outcome: text("outcome").notNull().default("solved"), // 'solved'|'partial'|'unsolved'
  status: text("status").notNull().default("draft"), // 'draft' (öneri) | 'confirmed'
  invalidated: boolean("invalidated").notNull().default(false),
  tsv: tsvector("tsv").generatedAlwaysAs(sql`to_tsvector('turkish', coalesce(title,'') || ' ' || coalesce(symptom,'') || ' ' || coalesce(error_code,'') || ' ' || coalesce(module,'') || ' ' || coalesce(root_cause,'') || ' ' || coalesce(resolution,''))`),
  occurredAt: ts("occurred_at"),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
}, (t) => [index("inc_tsv_idx").using("gin", t.tsv), index("inc_code_idx").on(t.errorCode)]);

// L3 semantik
export const facts = pgTable("facts", {
  id: serial("id").primaryKey(),
  subject: text("subject").notNull(),
  content: text("content").notNull(),
  confidence: real("confidence").notNull().default(0.7),
  source: text("source"), // 'incident:12' | 'conversation:x' | 'user' | 'doc:...'
  seenCount: integer("seen_count").notNull().default(1),
  invalidated: boolean("invalidated").notNull().default(false),
  tsv: tsvector("tsv").generatedAlwaysAs(sql`to_tsvector('turkish', coalesce(subject,'') || ' ' || coalesce(content,''))`),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
}, (t) => [index("fact_tsv_idx").using("gin", t.tsv)]);

// L4 prosedürel
export const procedures = pgTable("procedures", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  trigger: text("trigger").notNull(),
  module: text("module"),
  steps: jsonb("steps").$type<Array<{ n: number; action: string; sql?: string; expect?: string }>>().notNull(),
  verified: boolean("verified").notNull().default(false),
  uses: integer("uses").notNull().default(0),
  sourceIncidentId: integer("source_incident_id"),
  invalidated: boolean("invalidated").notNull().default(false),
  tsv: tsvector("tsv").generatedAlwaysAs(sql`to_tsvector('turkish', coalesce(title,'') || ' ' || coalesce(trigger,''))`),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
}, (t) => [index("proc_tsv_idx").using("gin", t.tsv)]);

// ───────── Bilgi tabanı ─────────
export const kbDocuments = pgTable("kb_documents", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  module: text("module"),
  sourcePath: text("source_path"),
  sha256: text("sha256").notNull(),
  origin: text("origin").notNull().default("seed"), // 'seed' | 'upload'
  createdAt: ts("created_at"),
}, (t) => [uniqueIndex("kbdoc_sha").on(t.sha256)]);

export const kbChunks = pgTable("kb_chunks", {
  id: serial("id").primaryKey(),
  documentId: integer("document_id").notNull().references(() => kbDocuments.id, { onDelete: "cascade" }),
  ord: integer("ord").notNull(),
  section: text("section"),
  content: text("content").notNull(),
  tsv: tsvector("tsv").generatedAlwaysAs(sql`to_tsvector('turkish', coalesce(section,'') || ' ' || content)`),
}, (t) => [index("kbchunk_tsv_idx").using("gin", t.tsv)]);

export const c4ErrorCodes = pgTable("c4_error_codes", {
  code: text("code").primaryKey(), // '-7'
  meaning: text("meaning").notNull(),
  action: text("action").notNull(),
});

// ───────── Karmed şema kataloğu (EDMX + schema-export) ─────────
export const schemaTables = pgTable("schema_tables", {
  id: serial("id").primaryKey(),
  owner: text("owner").notNull(), // HBYS | SISTEM
  tableName: text("table_name").notNull(), // AMELIYAT_LISTESI
  entityName: text("entity_name"), // AmeliyatListesi
  module: text("module"), // Hbys, Eczane, Lbys...
  columnCount: integer("column_count").notNull().default(0),
  numRows: integer("num_rows"),
  card: text("card").notNull().default(""), // embedding'e giden tablo kartı
  tsv: tsvector("tsv").generatedAlwaysAs(sql`to_tsvector('simple', replace(table_name,'_',' ') || ' ' || coalesce(entity_name,'') || ' ' || coalesce(module,''))`),
}, (t) => [uniqueIndex("st_owner_name").on(t.owner, t.tableName), index("st_tsv_idx").using("gin", t.tsv)]);

export const schemaColumns = pgTable("schema_columns", {
  id: serial("id").primaryKey(),
  tableId: integer("table_id").notNull().references(() => schemaTables.id, { onDelete: "cascade" }),
  columnName: text("column_name").notNull(),
  propertyName: text("property_name"),
  dataType: text("data_type"),
  maxLength: integer("max_length"),
  precision: integer("precision"),
  scale: integer("scale"),
  nullable: boolean("nullable").notNull().default(true),
  isPk: boolean("is_pk").notNull().default(false),
  ord: integer("ord").notNull().default(0),
}, (t) => [uniqueIndex("sc_tbl_col").on(t.tableId, t.columnName), index("sc_colname").on(t.columnName)]);

export const schemaRelations = pgTable("schema_relations", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  childTableId: integer("child_table_id").notNull().references(() => schemaTables.id, { onDelete: "cascade" }),
  childColumns: jsonb("child_columns").$type<string[]>().notNull(),
  parentTableId: integer("parent_table_id").notNull().references(() => schemaTables.id, { onDelete: "cascade" }),
  parentColumns: jsonb("parent_columns").$type<string[]>().notNull(),
});

export const schemaExtras = pgTable("schema_extras", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(), // 'trigger'|'view'|'index'|'sequence'|'check'
  name: text("name").notNull(),
  tableName: text("table_name"),
  detail: jsonb("detail").notNull().default({}),
  importedAt: ts("imported_at"),
});

// ───────── Yüklemeler ─────────
export const uploads = pgTable("uploads", {
  id: serial("id").primaryKey(),
  conversationId: text("conversation_id"),
  filename: text("filename").notNull(),
  mime: varchar("mime", { length: 200 }).notNull(),
  bytes: integer("bytes").notNull(),
  extractedText: text("extracted_text"),
  createdAt: ts("created_at"),
});

// ───────── Vektörler (çoklu model) ─────────
// sourceType: 'message'|'incident'|'fact'|'procedure'|'kb_chunk'|'schema_table'|'conversation_summary'
export const embeddings = pgTable("embeddings", {
  id: serial("id").primaryKey(),
  sourceType: text("source_type").notNull(),
  sourceId: text("source_id").notNull(),
  modelId: integer("model_id").notNull().references(() => embeddingModels.id, { onDelete: "cascade" }),
  contentHash: text("content_hash").notNull(),
  vec: vector("vec").notNull(),
  createdAt: ts("created_at"),
}, (t) => [uniqueIndex("emb_src_model").on(t.sourceType, t.sourceId, t.modelId)]);

export const embeddingJobs = pgTable("embedding_jobs", {
  id: serial("id").primaryKey(),
  sourceType: text("source_type").notNull(),
  sourceId: text("source_id").notNull(),
  modelId: integer("model_id"), // null → aktif model
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  createdAt: ts("created_at"),
}, (t) => [uniqueIndex("ejob_src").on(t.sourceType, t.sourceId, t.modelId)]);

export const loginAttempts = pgTable("login_attempts", {
  ip: text("ip").primaryKey(),
  failures: integer("failures").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  updatedAt: ts("updated_at"),
});

// ───────── Hatırlatıcılar ve rutin görevler ─────────
export const reminders = pgTable("reminders", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  note: text("note"),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  createdBy: text("created_by").notNull().default("user"), // 'user' | 'assistant'
  conversationId: text("conversation_id"),
  status: text("status").notNull().default("pending"), // 'pending' | 'fired' | 'done' | 'cancelled'
  firedAt: timestamp("fired_at", { withTimezone: true }),
  routineTaskId: integer("routine_task_id"),
  pushedAt: timestamp("pushed_at", { withTimezone: true }),
  createdAt: ts("created_at"),
}, (t) => [index("rem_due_idx").on(t.status, t.dueAt)]);

// schedule: { type: 'daily' } | { type: 'weekly', days: number[] (1=Pzt..7=Paz) } | { type: 'monthly', day: number (1-31) } | { type: 'once', date: 'YYYY-MM-DD' }
export type RoutineSchedule =
  | { type: "daily" } | { type: "weekly"; days: number[] } | { type: "monthly"; day: number } | { type: "once"; date: string };

export const routineTasks = pgTable("routine_tasks", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  schedule: jsonb("schedule").$type<RoutineSchedule>().notNull(),
  time: text("time"), // 'HH:MM' Europe/Istanbul; varsa o saatte alarm
  remind: boolean("remind").notNull().default(true),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
});

export const routineTaskRuns = pgTable("routine_task_runs", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").notNull().references(() => routineTasks.id, { onDelete: "cascade" }),
  forDate: text("for_date").notNull(), // 'YYYY-MM-DD' (Europe/Istanbul)
  status: text("status").notNull().default("done"), // 'done' | 'skipped'
  note: text("note"),
  doneAt: ts("done_at"),
}, (t) => [uniqueIndex("rtr_task_date").on(t.taskId, t.forDate)]);

// Web push abonelikleri (her cihaz/tarayıcı bir kayıt)
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  endpoint: text("endpoint").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  failures: integer("failures").notNull().default(0),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  createdAt: ts("created_at"),
}, (t) => [uniqueIndex("push_endpoint").on(t.endpoint)]);

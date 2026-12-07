// Sohbet API'si ↔ arayüz sözleşmesi. Hem sunucu hem istemci içe aktarabilir (server-only YOK).
//
// POST /api/chat   body: { id: conversationId, messages: UIMessage[] }  → AI SDK UI message stream
//   - Yalnızca son kullanıcı mesajı sunucuda DB'ye yazılır; geçmiş DB'den okunur.
//   - Ekler: kullanıcı mesajında FileUIPart (görsel: data URL) ve metne gömülü belge metni.
// GET  /api/conversations                 → ConversationListItem[]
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

export type UploadResult = {
  id: number;
  filename: string;
  mime: string;
  kind: "image" | "document";
  text?: string; // belge ise çıkarılan metin (kısaltılmış olabilir)
  truncated?: boolean;
};

export type ConversationListItem = { id: string; title: string; updatedAt: string; pinned: boolean };
export type IncidentListItem = IncidentDraft & { status: "draft" | "confirmed"; occurredAt: string };

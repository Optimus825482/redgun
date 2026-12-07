CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TABLE "app_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"assistant_name" text DEFAULT 'Redgun' NOT NULL,
	"password_hash" text NOT NULL,
	"password_is_default" boolean DEFAULT true NOT NULL,
	"session_version" integer DEFAULT 1 NOT NULL,
	"oracle_version" text DEFAULT '11g' NOT NULL,
	"schema_owner" text DEFAULT 'HBYS' NOT NULL,
	"db_privilege" text DEFAULT 'unknown' NOT NULL,
	"response_length" text DEFAULT 'normal' NOT NULL,
	"tts_enabled" boolean DEFAULT false NOT NULL,
	"tts_voice" text,
	"stt_mode" text DEFAULT 'browser' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "c4_error_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"meaning" text NOT NULL,
	"action" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text DEFAULT 'Yeni sohbet' NOT NULL,
	"summary" text,
	"summarized_up_to" integer DEFAULT 0 NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "embedding_jobs" (
	"id" serial PRIMARY KEY NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text NOT NULL,
	"model_id" integer,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "embedding_models" (
	"id" serial PRIMARY KEY NOT NULL,
	"provider_id" integer NOT NULL,
	"model_name" text NOT NULL,
	"dimensions" integer DEFAULT 1024 NOT NULL,
	"kind" text DEFAULT 'embed' NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"index_ready" boolean DEFAULT false NOT NULL,
	"last_test_at" timestamp with time zone,
	"last_test_ok" boolean,
	"last_test_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "embedding_providers" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text DEFAULT 'Voyage AI' NOT NULL,
	"kind" text DEFAULT 'voyage' NOT NULL,
	"base_url" text DEFAULT 'https://api.voyageai.com/v1' NOT NULL,
	"api_key_enc" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "embeddings" (
	"id" serial PRIMARY KEY NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text NOT NULL,
	"model_id" integer NOT NULL,
	"content_hash" text NOT NULL,
	"vec" vector NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "facts" (
	"id" serial PRIMARY KEY NOT NULL,
	"subject" text NOT NULL,
	"content" text NOT NULL,
	"confidence" real DEFAULT 0.7 NOT NULL,
	"source" text,
	"seen_count" integer DEFAULT 1 NOT NULL,
	"invalidated" boolean DEFAULT false NOT NULL,
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('turkish', coalesce(subject,'') || ' ' || coalesce(content,''))) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "incidents" (
	"id" serial PRIMARY KEY NOT NULL,
	"conversation_id" text,
	"title" text NOT NULL,
	"symptom" text NOT NULL,
	"module" text,
	"error_code" text,
	"tables" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"root_cause" text,
	"resolution" text,
	"sqls" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"outcome" text DEFAULT 'solved' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"invalidated" boolean DEFAULT false NOT NULL,
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('turkish', coalesce(title,'') || ' ' || coalesce(symptom,'') || ' ' || coalesce(error_code,'') || ' ' || coalesce(module,'') || ' ' || coalesce(root_cause,'') || ' ' || coalesce(resolution,''))) STORED,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kb_chunks" (
	"id" serial PRIMARY KEY NOT NULL,
	"document_id" integer NOT NULL,
	"ord" integer NOT NULL,
	"section" text,
	"content" text NOT NULL,
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('turkish', coalesce(section,'') || ' ' || content)) STORED
);
--> statement-breakpoint
CREATE TABLE "kb_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"module" text,
	"source_path" text,
	"sha256" text NOT NULL,
	"origin" text DEFAULT 'seed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "llm_models" (
	"id" serial PRIMARY KEY NOT NULL,
	"provider_id" integer NOT NULL,
	"model_name" text NOT NULL,
	"label" text,
	"capabilities" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"context_window" integer,
	"last_test_at" timestamp with time zone,
	"last_test_ok" boolean,
	"last_test_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "llm_providers" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"base_url" text NOT NULL,
	"api_key_enc" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "login_attempts" (
	"ip" text PRIMARY KEY NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" text PRIMARY KEY NOT NULL,
	"conversation_id" text NOT NULL,
	"seq" integer NOT NULL,
	"role" text NOT NULL,
	"parts" jsonb NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"sources" jsonb,
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('turkish', coalesce(text,''))) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "model_roles" (
	"role" text PRIMARY KEY NOT NULL,
	"model_id" integer
);
--> statement-breakpoint
CREATE TABLE "procedures" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"trigger" text NOT NULL,
	"module" text,
	"steps" jsonb NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL,
	"source_incident_id" integer,
	"invalidated" boolean DEFAULT false NOT NULL,
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('turkish', coalesce(title,'') || ' ' || coalesce(trigger,''))) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schema_columns" (
	"id" serial PRIMARY KEY NOT NULL,
	"table_id" integer NOT NULL,
	"column_name" text NOT NULL,
	"property_name" text,
	"data_type" text,
	"max_length" integer,
	"precision" integer,
	"scale" integer,
	"nullable" boolean DEFAULT true NOT NULL,
	"is_pk" boolean DEFAULT false NOT NULL,
	"ord" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schema_extras" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"table_name" text,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schema_relations" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"child_table_id" integer NOT NULL,
	"child_columns" jsonb NOT NULL,
	"parent_table_id" integer NOT NULL,
	"parent_columns" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schema_tables" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"table_name" text NOT NULL,
	"entity_name" text,
	"module" text,
	"column_count" integer DEFAULT 0 NOT NULL,
	"num_rows" integer,
	"card" text DEFAULT '' NOT NULL,
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', replace(table_name,'_',' ') || ' ' || coalesce(entity_name,'') || ' ' || coalesce(module,''))) STORED
);
--> statement-breakpoint
CREATE TABLE "search_providers" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"api_key_enc" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "soul_versions" (
	"id" serial PRIMARY KEY NOT NULL,
	"content" text NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "uploads" (
	"id" serial PRIMARY KEY NOT NULL,
	"conversation_id" text,
	"filename" text NOT NULL,
	"mime" varchar(200) NOT NULL,
	"bytes" integer NOT NULL,
	"extracted_text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "embedding_models" ADD CONSTRAINT "embedding_models_provider_id_embedding_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."embedding_providers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "embeddings" ADD CONSTRAINT "embeddings_model_id_embedding_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."embedding_models"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_chunks" ADD CONSTRAINT "kb_chunks_document_id_kb_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."kb_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_models" ADD CONSTRAINT "llm_models_provider_id_llm_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."llm_providers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_roles" ADD CONSTRAINT "model_roles_model_id_llm_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."llm_models"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schema_columns" ADD CONSTRAINT "schema_columns_table_id_schema_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."schema_tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schema_relations" ADD CONSTRAINT "schema_relations_child_table_id_schema_tables_id_fk" FOREIGN KEY ("child_table_id") REFERENCES "public"."schema_tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schema_relations" ADD CONSTRAINT "schema_relations_parent_table_id_schema_tables_id_fk" FOREIGN KEY ("parent_table_id") REFERENCES "public"."schema_tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conv_updated_idx" ON "conversations" USING btree ("updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ejob_src" ON "embedding_jobs" USING btree ("source_type","source_id","model_id");--> statement-breakpoint
CREATE UNIQUE INDEX "emb_src_model" ON "embeddings" USING btree ("source_type","source_id","model_id");--> statement-breakpoint
CREATE INDEX "fact_tsv_idx" ON "facts" USING gin ("tsv");--> statement-breakpoint
CREATE INDEX "inc_tsv_idx" ON "incidents" USING gin ("tsv");--> statement-breakpoint
CREATE INDEX "inc_code_idx" ON "incidents" USING btree ("error_code");--> statement-breakpoint
CREATE INDEX "kbchunk_tsv_idx" ON "kb_chunks" USING gin ("tsv");--> statement-breakpoint
CREATE UNIQUE INDEX "kbdoc_sha" ON "kb_documents" USING btree ("sha256");--> statement-breakpoint
CREATE UNIQUE INDEX "msg_conv_seq" ON "messages" USING btree ("conversation_id","seq");--> statement-breakpoint
CREATE INDEX "msg_tsv_idx" ON "messages" USING gin ("tsv");--> statement-breakpoint
CREATE INDEX "proc_tsv_idx" ON "procedures" USING gin ("tsv");--> statement-breakpoint
CREATE UNIQUE INDEX "sc_tbl_col" ON "schema_columns" USING btree ("table_id","column_name");--> statement-breakpoint
CREATE INDEX "sc_colname" ON "schema_columns" USING btree ("column_name");--> statement-breakpoint
CREATE UNIQUE INDEX "st_owner_name" ON "schema_tables" USING btree ("owner","table_name");--> statement-breakpoint
CREATE INDEX "st_tsv_idx" ON "schema_tables" USING gin ("tsv");
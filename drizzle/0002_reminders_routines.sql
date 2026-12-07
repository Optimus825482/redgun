CREATE TABLE "reminders" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"note" text,
	"due_at" timestamp with time zone NOT NULL,
	"created_by" text DEFAULT 'user' NOT NULL,
	"conversation_id" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"fired_at" timestamp with time zone,
	"routine_task_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "routine_task_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"task_id" integer NOT NULL,
	"for_date" text NOT NULL,
	"status" text DEFAULT 'done' NOT NULL,
	"note" text,
	"done_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "routine_tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"schedule" jsonb NOT NULL,
	"time" text,
	"remind" boolean DEFAULT true NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app_settings" ALTER COLUMN "assistant_name" SET DEFAULT '';--> statement-breakpoint
ALTER TABLE "routine_task_runs" ADD CONSTRAINT "routine_task_runs_task_id_routine_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."routine_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rem_due_idx" ON "reminders" USING btree ("status","due_at");--> statement-breakpoint
CREATE UNIQUE INDEX "rtr_task_date" ON "routine_task_runs" USING btree ("task_id","for_date");
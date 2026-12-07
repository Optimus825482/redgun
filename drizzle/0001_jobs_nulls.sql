DROP INDEX IF EXISTS "ejob_src";--> statement-breakpoint
CREATE UNIQUE INDEX "ejob_src" ON "embedding_jobs" ("source_type","source_id","model_id") NULLS NOT DISTINCT;

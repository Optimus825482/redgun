ALTER TABLE "search_providers" ALTER COLUMN "api_key_enc" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "search_providers" ADD COLUMN "base_url" text;--> statement-breakpoint
ALTER TABLE "search_providers" ADD COLUMN "priority" integer DEFAULT 0 NOT NULL;
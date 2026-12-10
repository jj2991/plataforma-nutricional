ALTER TABLE "patients" ADD COLUMN "app_access_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "app_access_rule" jsonb;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "app_access_from" timestamp with time zone;
ALTER TABLE "meal_templates" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "recipes" ADD COLUMN "favorite" boolean DEFAULT false NOT NULL;
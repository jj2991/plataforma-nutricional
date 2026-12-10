CREATE TABLE "service_locations" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"nutritionist_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "location_id" text;--> statement-breakpoint
ALTER TABLE "service_locations" ADD CONSTRAINT "service_locations_nutritionist_id_users_id_fk" FOREIGN KEY ("nutritionist_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "service_locations_nutri_idx" ON "service_locations" USING btree ("nutritionist_id");--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_location_id_service_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."service_locations"("id") ON DELETE no action ON UPDATE no action;
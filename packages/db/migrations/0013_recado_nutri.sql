CREATE TABLE "nutri_notice_targets" (
	"notice_id" text NOT NULL,
	"patient_id" text NOT NULL,
	CONSTRAINT "nutri_notice_targets_notice_id_patient_id_pk" PRIMARY KEY("notice_id","patient_id")
);
--> statement-breakpoint
CREATE TABLE "nutri_notice_views" (
	"notice_id" text NOT NULL,
	"patient_id" text NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nutri_notice_views_notice_id_patient_id_pk" PRIMARY KEY("notice_id","patient_id")
);
--> statement-breakpoint
CREATE TABLE "nutri_notices" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"nutritionist_id" text NOT NULL,
	"text" text NOT NULL,
	"all_patients" boolean DEFAULT false NOT NULL,
	"recipient_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "nutri_notice_targets" ADD CONSTRAINT "nutri_notice_targets_notice_id_nutri_notices_id_fk" FOREIGN KEY ("notice_id") REFERENCES "public"."nutri_notices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nutri_notice_targets" ADD CONSTRAINT "nutri_notice_targets_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nutri_notice_views" ADD CONSTRAINT "nutri_notice_views_notice_id_nutri_notices_id_fk" FOREIGN KEY ("notice_id") REFERENCES "public"."nutri_notices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nutri_notice_views" ADD CONSTRAINT "nutri_notice_views_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nutri_notices" ADD CONSTRAINT "nutri_notices_nutritionist_id_users_id_fk" FOREIGN KEY ("nutritionist_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "nutri_notice_targets_patient_idx" ON "nutri_notice_targets" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "nutri_notices_nutri_idx" ON "nutri_notices" USING btree ("nutritionist_id","expires_at");
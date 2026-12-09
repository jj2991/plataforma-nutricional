CREATE INDEX "anamneses_patient_idx" ON "anamneses" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "assessments_patient_idx" ON "assessments" USING btree ("patient_id","date");--> statement-breakpoint
CREATE INDEX "charges_patient_idx" ON "charges" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "charges_nutri_idx" ON "charges" USING btree ("nutritionist_id");--> statement-breakpoint
CREATE INDEX "day_templates_owner_idx" ON "day_templates" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "diet_plans_patient_idx" ON "diet_plans" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "files_patient_idx" ON "files" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "payments_charge_idx" ON "payments" USING btree ("charge_id");--> statement-breakpoint
CREATE INDEX "photos_patient_idx" ON "photos" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "pv_patient_idx" ON "plan_versions" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "recipes_owner_idx" ON "recipes" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "targets_patient_idx" ON "targets" USING btree ("patient_id");
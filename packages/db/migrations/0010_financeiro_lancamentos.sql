ALTER TABLE "charges" ADD COLUMN "kind" text DEFAULT 'receita' NOT NULL;--> statement-breakpoint
ALTER TABLE "charges" ADD COLUMN "entry_date" date DEFAULT (now() at time zone 'America/Sao_Paulo')::date NOT NULL;--> statement-breakpoint
ALTER TABLE "charges" ADD COLUMN "method" text;--> statement-breakpoint
ALTER TABLE "charges" ADD COLUMN "paid" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "charges" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "charges" ADD COLUMN "receipt_number" integer;--> statement-breakpoint
ALTER TABLE "charges" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "nutritionist_settings" ADD COLUMN "professional" jsonb;--> statement-breakpoint
CREATE INDEX "charges_entry_idx" ON "charges" USING btree ("nutritionist_id","entry_date");--> statement-breakpoint
-- Cobranças antigas viram lançamentos: data = vencimento (ou criação), pago se os pagamentos cobriram o valor.
UPDATE "charges" c SET
  "entry_date" = coalesce(c."due_date", (c."created_at" at time zone 'America/Sao_Paulo')::date),
  "paid" = coalesce((select sum(p."amount_cents") from "payments" p where p."charge_id" = c."id"), 0) >= c."amount_cents",
  "method" = (select p."method" from "payments" p where p."charge_id" = c."id" and p."amount_cents" > 0 order by p."received_on" desc limit 1);--> statement-breakpoint
-- Despesas antigas viram lançamentos de despesa.
INSERT INTO "charges" ("nutritionist_id", "description", "amount_cents", "kind", "entry_date", "paid")
  SELECT "nutritionist_id", "description", "amount_cents", 'despesa', "paid_on", true FROM "expenses";

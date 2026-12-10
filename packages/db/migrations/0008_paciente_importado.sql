ALTER TABLE "patients" ALTER COLUMN "birth_date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "patients" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "patients" ALTER COLUMN "mobile" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "patients" ALTER COLUMN "cpf_encrypted" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "patients" ALTER COLUMN "cpf_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "patients" ALTER COLUMN "sex" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "external_ref" text;
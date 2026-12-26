ALTER TYPE "public"."entity_type" ADD VALUE 'vacation';--> statement-breakpoint
CREATE TABLE "vacations" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"title" text,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "vacations_dates_check" CHECK ("vacations"."end_date" >= "vacations"."start_date")
);
--> statement-breakpoint
ALTER TABLE "vacations" ADD CONSTRAINT "vacations_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vacations_user_id_start_date_idx" ON "vacations" USING btree ("user_id","start_date");
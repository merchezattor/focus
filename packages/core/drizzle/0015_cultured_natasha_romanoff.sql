ALTER TYPE "public"."action_type" ADD VALUE 'check_in';--> statement-breakpoint
ALTER TYPE "public"."action_type" ADD VALUE 'undo_check_in';--> statement-breakpoint
CREATE TABLE "habit_check_ins" (
	"id" text PRIMARY KEY NOT NULL,
	"habit_id" text NOT NULL,
	"user_id" text NOT NULL,
	"date" date NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "habit_check_ins" ADD CONSTRAINT "habit_check_ins_habit_id_habits_id_fk" FOREIGN KEY ("habit_id") REFERENCES "public"."habits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habit_check_ins" ADD CONSTRAINT "habit_check_ins_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "habit_check_ins_habit_id_date_idx" ON "habit_check_ins" USING btree ("habit_id","date");--> statement-breakpoint
CREATE INDEX "habit_check_ins_user_id_idx" ON "habit_check_ins" USING btree ("user_id");
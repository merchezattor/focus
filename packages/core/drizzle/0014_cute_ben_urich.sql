CREATE TYPE "public"."habit_status" AS ENUM('working', 'frozen', 'archived');--> statement-breakpoint
ALTER TYPE "public"."entity_type" ADD VALUE 'habit';--> statement-breakpoint
CREATE TABLE "habit_freeze_periods" (
	"id" text PRIMARY KEY NOT NULL,
	"habit_id" text NOT NULL,
	"user_id" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "habit_freeze_periods_dates_check" CHECK ("habit_freeze_periods"."end_date" is null or "habit_freeze_periods"."end_date" >= "habit_freeze_periods"."start_date")
);
--> statement-breakpoint
CREATE TABLE "habits" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"emoji" text NOT NULL,
	"status" "habit_status" DEFAULT 'working' NOT NULL,
	"goal_id" text,
	"order_num" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "habit_freeze_periods" ADD CONSTRAINT "habit_freeze_periods_habit_id_habits_id_fk" FOREIGN KEY ("habit_id") REFERENCES "public"."habits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habit_freeze_periods" ADD CONSTRAINT "habit_freeze_periods_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "habit_freeze_periods_habit_id_start_date_idx" ON "habit_freeze_periods" USING btree ("habit_id","start_date");--> statement-breakpoint
CREATE UNIQUE INDEX "habit_freeze_periods_one_open_idx" ON "habit_freeze_periods" USING btree ("habit_id") WHERE "habit_freeze_periods"."end_date" is null;--> statement-breakpoint
CREATE INDEX "habits_user_id_order_num_idx" ON "habits" USING btree ("user_id","order_num");--> statement-breakpoint
CREATE INDEX "comments_user_id_idx" ON "comments" USING btree ("user_id");
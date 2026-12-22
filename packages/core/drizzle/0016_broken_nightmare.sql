CREATE TABLE "milestone_links" (
	"id" text PRIMARY KEY NOT NULL,
	"milestone_id" text NOT NULL,
	"goal_id" text,
	"project_id" text,
	"user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "milestone_links_one_target_check" CHECK (("milestone_links"."goal_id" is null) <> ("milestone_links"."project_id" is null))
);
--> statement-breakpoint
ALTER TABLE "milestone_links" ADD CONSTRAINT "milestone_links_milestone_id_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."milestones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone_links" ADD CONSTRAINT "milestone_links_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone_links" ADD CONSTRAINT "milestone_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone_links" ADD CONSTRAINT "milestone_links_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "milestone_links_milestone_id_goal_id_idx" ON "milestone_links" USING btree ("milestone_id","goal_id");--> statement-breakpoint
CREATE UNIQUE INDEX "milestone_links_milestone_id_project_id_idx" ON "milestone_links" USING btree ("milestone_id","project_id");--> statement-breakpoint
CREATE INDEX "milestone_links_user_id_idx" ON "milestone_links" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "milestone_links_goal_id_idx" ON "milestone_links" USING btree ("goal_id");--> statement-breakpoint
CREATE INDEX "milestone_links_project_id_idx" ON "milestone_links" USING btree ("project_id");
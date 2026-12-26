import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { describe, expect, it } from "vitest";
import * as schema from "../schema";

const drizzleDir = join(
	dirname(fileURLToPath(import.meta.url)),
	"../../../drizzle",
);

const journal = JSON.parse(
	readFileSync(join(drizzleDir, "meta/_journal.json"), "utf8"),
) as { entries: Array<{ idx: number; tag: string }> };
const latest = journal.entries[journal.entries.length - 1];

describe("migrations", () => {
	it("are in sync with schema.ts: pnpm db:generate has nothing left to generate", async () => {
		const snapshot = JSON.parse(
			readFileSync(
				join(
					drizzleDir,
					`meta/${String(latest.idx).padStart(4, "0")}_snapshot.json`,
				),
				"utf8",
			),
		);
		const current = generateDrizzleJson(schema as never, snapshot.id);
		const statements = await generateMigration(snapshot, current);
		expect(statements).toEqual([]);
	});

	it("have a .sql file for every journal entry", () => {
		const files = new Set(readdirSync(drizzleDir));
		for (const entry of journal.entries) {
			expect(files.has(`${entry.tag}.sql`), entry.tag).toBe(true);
		}
	});

	it("ship the habit tables, the cascade and the habit entity type", () => {
		const sql = readdirSync(drizzleDir)
			.filter((f) => f.endsWith(".sql"))
			.map((f) => readFileSync(join(drizzleDir, f), "utf8"))
			.join("\n");
		expect(sql).toContain('CREATE TABLE "habits"');
		expect(sql).toContain('CREATE TABLE "habit_freeze_periods"');
		expect(sql).toContain(
			"CREATE TYPE \"public\".\"habit_status\" AS ENUM('working', 'frozen', 'archived')",
		);
		expect(sql).toContain(
			'ALTER TYPE "public"."entity_type" ADD VALUE \'habit\'',
		);
		expect(sql).toMatch(
			/"habit_freeze_periods_habit_id_habits_id_fk" FOREIGN KEY \("habit_id"\) REFERENCES "public"\."habits"\("id"\) ON DELETE cascade/,
		);
	});

	it("ship the Check-in table, its unique date index, the cascade and the check_in/undo_check_in action types", () => {
		const sql = readdirSync(drizzleDir)
			.filter((f) => f.endsWith(".sql"))
			.map((f) => readFileSync(join(drizzleDir, f), "utf8"))
			.join("\n");
		expect(sql).toContain('CREATE TABLE "habit_check_ins"');
		expect(sql).toContain(
			'CREATE UNIQUE INDEX "habit_check_ins_habit_id_date_idx" ON "habit_check_ins" USING btree ("habit_id","date")',
		);
		expect(sql).toMatch(
			/"habit_check_ins_habit_id_habits_id_fk" FOREIGN KEY \("habit_id"\) REFERENCES "public"\."habits"\("id"\) ON DELETE cascade/,
		);
		expect(sql).toContain(
			'ALTER TYPE "public"."action_type" ADD VALUE \'check_in\'',
		);
		expect(sql).toContain(
			'ALTER TYPE "public"."action_type" ADD VALUE \'undo_check_in\'',
		);
	});

	it("ship the Vacation table, its dates check, the user cascade and the vacation entity type", () => {
		const sql = readdirSync(drizzleDir)
			.filter((f) => f.endsWith(".sql"))
			.map((f) => readFileSync(join(drizzleDir, f), "utf8"))
			.join("\n");
		expect(sql).toContain('CREATE TABLE "vacations"');
		expect(sql).toContain(
			'CONSTRAINT "vacations_dates_check" CHECK ("vacations"."end_date" >= "vacations"."start_date")',
		);
		expect(sql).toMatch(
			/"vacations_user_id_user_id_fk" FOREIGN KEY \("user_id"\) REFERENCES "public"\."user"\("id"\) ON DELETE cascade/,
		);
		expect(sql).toContain(
			'ALTER TYPE "public"."entity_type" ADD VALUE \'vacation\'',
		);
	});

	it("ship the Milestone link table, its one-target check, and cascades on its Milestone, Goal and Project", () => {
		const sql = readdirSync(drizzleDir)
			.filter((f) => f.endsWith(".sql"))
			.map((f) => readFileSync(join(drizzleDir, f), "utf8"))
			.join("\n");
		expect(sql).toContain('CREATE TABLE "milestone_links"');
		expect(sql).toContain(
			'CONSTRAINT "milestone_links_one_target_check" CHECK (("milestone_links"."goal_id" is null) <> ("milestone_links"."project_id" is null))',
		);
		for (const [column, table] of [
			["milestone_id", "milestones"],
			["goal_id", "goals"],
			["project_id", "projects"],
		]) {
			expect(sql).toMatch(
				new RegExp(
					`"milestone_links_${column}_${table}_id_fk" FOREIGN KEY \\("${column}"\\) REFERENCES "public"\\."${table}"\\("id"\\) ON DELETE cascade`,
				),
			);
		}
		expect(sql).toContain(
			'CREATE UNIQUE INDEX "milestone_links_milestone_id_goal_id_idx" ON "milestone_links" USING btree ("milestone_id","goal_id")',
		);
		expect(sql).toContain(
			'CREATE UNIQUE INDEX "milestone_links_milestone_id_project_id_idx" ON "milestone_links" USING btree ("milestone_id","project_id")',
		);
	});
});

import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
	actionTypeEnum,
	entityTypeEnum,
	goals,
	habitCheckIns,
	habitFreezePeriods,
	habitStatusEnum,
	habits,
	milestoneLinks,
	milestones,
	projects,
	user,
	vacations,
} from "../schema";

function foreignKeyTo(
	table: Parameters<typeof getTableConfig>[0],
	column: string,
) {
	const fks = getTableConfig(table).foreignKeys.map((fk) => ({
		fk,
		ref: fk.reference(),
	}));
	return fks.find(({ ref }) => ref.columns.some((c) => c.name === column));
}

describe("habit schema", () => {
	it("uses the project status words, without Complete", () => {
		expect(habitStatusEnum.enumValues).toEqual([
			"working",
			"frozen",
			"archived",
		]);
	});

	it("adds habit to the activity log entity types", () => {
		expect(entityTypeEnum.enumValues).toContain("habit");
	});

	it("removes Freeze periods when a Habit is hard-deleted", () => {
		const found = foreignKeyTo(habitFreezePeriods, "habit_id");
		expect(found?.ref.foreignTable).toBe(habits);
		expect(found?.fk.onDelete).toBe("cascade");
	});

	it("keeps the Habit when its Goal is deleted", () => {
		const found = foreignKeyTo(habits, "goal_id");
		expect(found?.ref.foreignTable).toBe(goals);
		expect(found?.fk.onDelete).toBe("set null");
	});

	it("requires an owner on habits and Freeze periods, removed with the user", () => {
		for (const table of [habits, habitFreezePeriods]) {
			const column = getTableConfig(table).columns.find(
				(c) => c.name === "user_id",
			);
			expect(column?.notNull).toBe(true);
			const found = foreignKeyTo(table, "user_id");
			expect(found?.ref.foreignTable).toBe(user);
			expect(found?.fk.onDelete).toBe("cascade");
		}
	});

	it("requires title and emoji, and defaults status to working", () => {
		const cols = Object.fromEntries(
			getTableConfig(habits).columns.map((c) => [c.name, c]),
		);
		expect(cols.title.notNull).toBe(true);
		expect(cols.emoji.notNull).toBe(true);
		expect(cols.status.default).toBe("working");
		expect(cols.description.notNull).toBe(false);
		expect(cols.goal_id.notNull).toBe(false);
	});

	it("allows an open Freeze period (no end date) and stores local dates as strings", () => {
		const cols = Object.fromEntries(
			getTableConfig(habitFreezePeriods).columns.map((c) => [c.name, c]),
		);
		expect(cols.start_date.notNull).toBe(true);
		expect(cols.end_date.notNull).toBe(false);
		expect(cols.start_date.dataType).toBe("string");
	});

	it("allows at most one open Freeze period per Habit", () => {
		const idx = getTableConfig(habitFreezePeriods).indexes.find(
			(i) => i.config.name === "habit_freeze_periods_one_open_idx",
		);
		expect(idx?.config.unique).toBe(true);
		expect(idx?.config.where).toBeDefined();
	});
});

describe("Check-in schema", () => {
	it("allows at most one Check-in per Habit per date", () => {
		const idx = getTableConfig(habitCheckIns).indexes.find(
			(i) => i.config.name === "habit_check_ins_habit_id_date_idx",
		);
		expect(idx?.config.unique).toBe(true);
		expect(
			idx?.config.columns.map((c) => (c as { name: string }).name),
		).toEqual(["habit_id", "date"]);
	});

	it("stores the local date as a plain date string, not a timestamp", () => {
		const date = getTableConfig(habitCheckIns).columns.find(
			(c) => c.name === "date",
		);
		expect(date?.notNull).toBe(true);
		expect(date?.dataType).toBe("string");
		expect(date?.getSQLType()).toBe("date");
	});

	it("removes Check-ins when a Habit is hard-deleted", () => {
		const found = foreignKeyTo(habitCheckIns, "habit_id");
		expect(found?.ref.foreignTable).toBe(habits);
		expect(found?.fk.onDelete).toBe("cascade");
	});

	it("requires an owner on Check-ins, removed with the user", () => {
		const column = getTableConfig(habitCheckIns).columns.find(
			(c) => c.name === "user_id",
		);
		expect(column?.notNull).toBe(true);
		const found = foreignKeyTo(habitCheckIns, "user_id");
		expect(found?.ref.foreignTable).toBe(user);
		expect(found?.fk.onDelete).toBe("cascade");
	});

	it("adds check_in and undo_check_in to the activity log action types", () => {
		expect(actionTypeEnum.enumValues).toContain("check_in");
		expect(actionTypeEnum.enumValues).toContain("undo_check_in");
	});
});

describe("Milestone link schema", () => {
	const foreignTables = (table: Parameters<typeof getTableConfig>[0]) =>
		getTableConfig(table).foreignKeys.map((fk) => fk.reference().foreignTable);

	it("removes a Milestone's links when the Milestone is deleted", () => {
		const found = foreignKeyTo(milestoneLinks, "milestone_id");
		expect(found?.ref.foreignTable).toBe(milestones);
		expect(found?.fk.onDelete).toBe("cascade");
	});

	it("removes only the links when a Goal is deleted", () => {
		const found = foreignKeyTo(milestoneLinks, "goal_id");
		expect(found?.ref.foreignTable).toBe(goals);
		expect(found?.fk.onDelete).toBe("cascade");
	});

	it("removes only the links when a Project or Group is deleted", () => {
		const found = foreignKeyTo(milestoneLinks, "project_id");
		expect(found?.ref.foreignTable).toBe(projects);
		expect(found?.fk.onDelete).toBe("cascade");
	});

	it("never deletes a Milestone, Goal or Project through a link", () => {
		for (const table of [milestones, goals, projects]) {
			expect(foreignTables(table)).not.toContain(milestoneLinks);
		}
	});

	it("requires an owner on links, removed with the user", () => {
		const column = getTableConfig(milestoneLinks).columns.find(
			(c) => c.name === "user_id",
		);
		expect(column?.notNull).toBe(true);
		const found = foreignKeyTo(milestoneLinks, "user_id");
		expect(found?.ref.foreignTable).toBe(user);
		expect(found?.fk.onDelete).toBe("cascade");
	});

	it("needs exactly one Goal or Project per link", () => {
		const config = getTableConfig(milestoneLinks);
		expect(
			config.checks.find((c) => c.name === "milestone_links_one_target_check"),
		).toBeDefined();
		const cols = Object.fromEntries(config.columns.map((c) => [c.name, c]));
		expect(cols.goal_id.notNull).toBe(false);
		expect(cols.project_id.notNull).toBe(false);
		expect(cols.milestone_id.notNull).toBe(true);
	});

	it("lets one Goal or Project link to many Milestones: uniqueness is per Milestone", () => {
		const unique = getTableConfig(milestoneLinks)
			.indexes.filter((i) => i.config.unique)
			.map((i) =>
				i.config.columns.map((c) => (c as { name: string }).name).join(","),
			)
			.sort();
		expect(unique).toEqual(["milestone_id,goal_id", "milestone_id,project_id"]);
	});
});

describe("Vacation schema", () => {
	const columns = () =>
		Object.fromEntries(
			getTableConfig(vacations).columns.map((c) => [c.name, c]),
		);

	it("requires an owner, a start date and an end date, and keeps the title optional", () => {
		const cols = columns();
		expect(cols.user_id.notNull).toBe(true);
		expect(cols.start_date.notNull).toBe(true);
		expect(cols.end_date.notNull).toBe(true);
		expect(cols.title.notNull).toBe(false);
	});

	it("stores local dates as plain date strings, not timestamps", () => {
		const cols = columns();
		for (const name of ["start_date", "end_date"]) {
			expect(cols[name].dataType).toBe("string");
			expect(cols[name].getSQLType()).toBe("date");
		}
	});

	it("is removed with the user and is tied to no Habit", () => {
		const found = foreignKeyTo(vacations, "user_id");
		expect(found?.ref.foreignTable).toBe(user);
		expect(found?.fk.onDelete).toBe("cascade");
		expect(foreignKeyTo(vacations, "habit_id")).toBeUndefined();
	});

	it("refuses an end date before the start date in the database too", () => {
		expect(
			getTableConfig(vacations).checks.find(
				(c) => c.name === "vacations_dates_check",
			),
		).toBeDefined();
	});

	it("adds vacation to the activity log entity types", () => {
		expect(entityTypeEnum.enumValues).toContain("vacation");
	});
});

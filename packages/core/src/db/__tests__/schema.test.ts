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
	user,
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

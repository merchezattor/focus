import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
	entityTypeEnum,
	goals,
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

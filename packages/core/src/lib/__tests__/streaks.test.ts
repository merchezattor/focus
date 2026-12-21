import { describe, expect, it } from "vitest";
import { computeStreak, streakForStatus } from "../streaks";

const TODAY = "2026-12-21";

/** `count` consecutive dates ending on `end` (inclusive). */
function run(end: string, count: number): string[] {
	const [y, m, d] = end.split("-").map(Number);
	return Array.from({ length: count }, (_, i) =>
		new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10),
	);
}

describe("computeStreak", () => {
	it("is 0 with no Check-ins", () => {
		expect(
			computeStreak({ checkIns: [], freezePeriods: [], today: TODAY }),
		).toEqual({ streak: 0, longestStreak: 0, checkedInToday: false });
	});

	describe("pending today", () => {
		it("keeps the Streak at 12 at 09:00 with no Check-in yet, and 13 once checked in", () => {
			const previous = run("2026-12-20", 12);
			const pending = computeStreak({
				checkIns: previous,
				freezePeriods: [],
				today: TODAY,
			});
			expect(pending).toEqual({
				streak: 12,
				longestStreak: 12,
				checkedInToday: false,
			});

			const done = computeStreak({
				checkIns: [...previous, TODAY],
				freezePeriods: [],
				today: TODAY,
			});
			expect(done).toEqual({
				streak: 13,
				longestStreak: 13,
				checkedInToday: true,
			});
		});

		it("counts a Check-in today alone as 1", () => {
			expect(
				computeStreak({ checkIns: [TODAY], freezePeriods: [], today: TODAY })
					.streak,
			).toBe(1);
		});
	});

	describe("missed day", () => {
		it("resets the Streak to 0 when yesterday was missed", () => {
			const result = computeStreak({
				checkIns: run("2026-12-19", 5),
				freezePeriods: [],
				today: TODAY,
			});
			expect(result.streak).toBe(0);
			expect(result.longestStreak).toBe(5);
		});

		it("counts again from 1 after the gap", () => {
			const result = computeStreak({
				checkIns: [...run("2026-12-17", 5), "2026-12-20", TODAY],
				freezePeriods: [],
				today: TODAY,
			});
			expect(result.streak).toBe(2);
			expect(result.longestStreak).toBe(5);
		});
	});

	describe("Freeze periods", () => {
		const before = run("2026-12-10", 20);

		it("skips a closed 5-day Freeze period: 20 stays 20, then continues", () => {
			const freeze = [{ startDate: "2026-12-11", endDate: "2026-12-15" }];
			const stays = computeStreak({
				checkIns: before,
				freezePeriods: freeze,
				today: "2026-12-16",
			});
			expect(stays.streak).toBe(20);

			const continues = computeStreak({
				checkIns: [...before, "2026-12-16"],
				freezePeriods: freeze,
				today: "2026-12-16",
			});
			expect(continues.streak).toBe(21);
		});

		it("skips the first and the last day of a Freeze period (both inclusive)", () => {
			const result = computeStreak({
				checkIns: [...before, "2026-12-13"],
				freezePeriods: [{ startDate: "2026-12-11", endDate: "2026-12-12" }],
				today: "2026-12-13",
			});
			// 20 + frozen 11th and 12th skipped + 13th counted.
			expect(result.streak).toBe(21);
		});

		it("the day after a Freeze period ends is an ordinary day", () => {
			const result = computeStreak({
				checkIns: before,
				freezePeriods: [{ startDate: "2026-12-11", endDate: "2026-12-12" }],
				today: "2026-12-14",
			});
			// 13th was missed (not frozen, not today).
			expect(result.streak).toBe(0);
			expect(result.longestStreak).toBe(20);
		});

		it("an open Freeze period keeps the Streak for as long as it lasts", () => {
			const result = computeStreak({
				checkIns: before,
				freezePeriods: [{ startDate: "2026-12-11", endDate: null }],
				today: TODAY,
			});
			expect(result.streak).toBe(20);
		});

		it("a Check-in on a Frozen day counts", () => {
			const result = computeStreak({
				checkIns: [...before, "2026-12-12", "2026-12-14"],
				freezePeriods: [{ startDate: "2026-12-11", endDate: "2026-12-14" }],
				today: "2026-12-15",
			});
			// 20 + 12th + 14th; 11th and 13th skipped; 15th pending.
			expect(result.streak).toBe(22);
		});
	});

	describe("Archived days", () => {
		it("count as missed: Archived for a full day, back to Working → Streak 0, Longest kept", () => {
			// 20 Check-ins up to the 18th. Archived the 19th and 20th with no
			// Check-ins, Working again today (21st).
			const checkIns = run("2026-12-18", 20);
			const back = computeStreak({
				checkIns,
				freezePeriods: [],
				today: TODAY,
			});
			expect(back.streak).toBe(0);
			expect(back.longestStreak).toBe(20);

			const checkedIn = computeStreak({
				checkIns: [...checkIns, TODAY],
				freezePeriods: [],
				today: TODAY,
			});
			expect(checkedIn.streak).toBe(1);
			expect(checkedIn.longestStreak).toBe(20);
		});
	});

	describe("Longest streak", () => {
		it("is the highest run ever reached, across gaps", () => {
			const result = computeStreak({
				checkIns: [
					...run("2026-12-03", 3),
					...run("2026-12-12", 7),
					...run("2026-12-20", 2),
				],
				freezePeriods: [],
				today: TODAY,
			});
			expect(result.longestStreak).toBe(7);
			expect(result.streak).toBe(2);
		});
	});

	describe("explicit dates (ticket 03 backfill)", () => {
		it("counts Check-ins before anything else, with no lower limit", () => {
			const result = computeStreak({
				checkIns: run("2020-02-29", 3),
				freezePeriods: [],
				today: "2020-03-01",
			});
			expect(result.streak).toBe(3);
		});

		it("crosses month and year boundaries", () => {
			const result = computeStreak({
				checkIns: ["2025-12-31", "2026-01-01", "2026-01-02"],
				freezePeriods: [],
				today: "2026-01-02",
			});
			expect(result.streak).toBe(3);
		});

		it("ignores Check-ins after today", () => {
			const result = computeStreak({
				checkIns: ["2026-12-20", "2026-12-22", "2026-12-23"],
				freezePeriods: [],
				today: TODAY,
			});
			expect(result).toEqual({
				streak: 1,
				longestStreak: 1,
				checkedInToday: false,
			});
		});
	});
});

describe("streakForStatus", () => {
	const summary = { streak: 7, longestStreak: 20, checkedInToday: true };

	it("shows 0 for an Archived Habit and keeps its Longest streak", () => {
		expect(streakForStatus("archived", summary)).toEqual({
			streak: 0,
			longestStreak: 20,
			checkedInToday: true,
		});
	});

	it.each(["working", "frozen"] as const)("passes %s through", (status) => {
		expect(streakForStatus(status, summary)).toEqual(summary);
	});
});

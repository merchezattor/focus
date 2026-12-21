import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRecordingDb, type RecordedQuery } from "./helpers/recording-db";

const h = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("../../db", () => ({ getDb: () => h.db }));
vi.mock("../actions", () => ({ logAction: vi.fn() }));

import { logAction } from "../actions";
import { checkIn, readHabitStreaks, undoCheckIn } from "../check-ins";
import { HabitNotFoundError } from "../habits";

const USER = "user-123";
const HABIT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_HABIT = "33333333-3333-4333-8333-333333333333";
const DATE = "2026-12-21";

function useDb(results: unknown[]) {
	const rec = createRecordingDb(results);
	h.db = rec.db;
	return rec.queries;
}

/** Every query must filter by the caller's user_id. */
function expectScopedToUser(q: RecordedQuery) {
	expect(q.where, `${q.op} ${q.table} has no WHERE`).toBeDefined();
	expect(q.where).toContain(`"${q.table}"."user_id" = $`);
	expect(q.params).toContain(USER);
}

const ops = (queries: RecordedQuery[]) =>
	queries.map((q) => `${q.op} ${q.table}`);

const habit = { id: HABIT_ID, title: "Meditate" };

describe("checkIn", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("inserts one Check-in for the given local date, owned by the caller", async () => {
		const queries = useDb([[habit], [{ id: "c1" }]]);
		const result = await checkIn(HABIT_ID, DATE, USER);
		expect(result).toEqual({ created: true });
		expect(ops(queries)).toEqual(["select habits", "insert habit_check_ins"]);
		expect(queries[1].values).toMatchObject({
			habitId: HABIT_ID,
			userId: USER,
			date: DATE,
		});
	});

	it("looks the Habit up by id AND owner before writing", async () => {
		const queries = useDb([[habit], [{ id: "c1" }]]);
		await checkIn(HABIT_ID, DATE, USER);
		expectScopedToUser(queries[0]);
		expect(queries[0].params).toContain(HABIT_ID);
	});

	it("lets the database decide duplicates: ON CONFLICT DO NOTHING on (habit_id, date)", async () => {
		const queries = useDb([[habit], [{ id: "c1" }]]);
		await checkIn(HABIT_ID, DATE, USER);
		expect(queries[1].onConflictDoNothing).toEqual(["habit_id", "date"]);
	});

	it("a repeat Check-in returns created:false and logs nothing", async () => {
		useDb([[habit], []]);
		const result = await checkIn(HABIT_ID, DATE, USER);
		expect(result).toEqual({ created: false });
		expect(logAction).not.toHaveBeenCalled();
	});

	it("rejects another user's Habit, writing and logging nothing", async () => {
		const queries = useDb([[]]);
		await expect(checkIn(OTHER_HABIT, DATE, USER)).rejects.toBeInstanceOf(
			HabitNotFoundError,
		);
		expect(ops(queries)).toEqual(["select habits"]);
		expect(logAction).not.toHaveBeenCalled();
	});

	it("takes any date as given, including one before the Habit existed", async () => {
		const queries = useDb([[habit], [{ id: "c1" }]]);
		await checkIn(HABIT_ID, "2019-01-01", USER);
		expect(queries[1].values).toMatchObject({ date: "2019-01-01" });
	});

	it("logs a habit check_in with the user as actor", async () => {
		useDb([[habit], [{ id: "c1" }]]);
		await checkIn(HABIT_ID, DATE, USER);
		expect(logAction).toHaveBeenCalledWith(
			expect.objectContaining({
				entityId: HABIT_ID,
				entityType: "habit",
				actionType: "check_in",
				actorId: USER,
				actorType: "user",
				userId: USER,
				changes: { date: DATE },
				metadata: { title: "Meditate", tokenName: undefined },
			}),
		);
	});

	it("logs an agent actor with its token name", async () => {
		useDb([[habit], [{ id: "c1" }]]);
		await checkIn(HABIT_ID, DATE, USER, "agent", "claude");
		expect(logAction).toHaveBeenCalledWith(
			expect.objectContaining({
				actionType: "check_in",
				actorType: "agent",
				metadata: { title: "Meditate", tokenName: "claude" },
			}),
		);
	});
});

describe("undoCheckIn", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("deletes only that Habit's Check-in on that date, scoped to the caller", async () => {
		const queries = useDb([[habit], [{ id: "c1" }]]);
		const result = await undoCheckIn(HABIT_ID, DATE, USER);
		expect(result).toEqual({ removed: true });
		expect(ops(queries)).toEqual(["select habits", "delete habit_check_ins"]);
		expectScopedToUser(queries[0]);
		expectScopedToUser(queries[1]);
		expect(queries[1].params).toEqual(
			expect.arrayContaining([HABIT_ID, USER, DATE]),
		);
	});

	it("undoing a date with no Check-in removes nothing and logs nothing", async () => {
		useDb([[habit], []]);
		const result = await undoCheckIn(HABIT_ID, DATE, USER);
		expect(result).toEqual({ removed: false });
		expect(logAction).not.toHaveBeenCalled();
	});

	it("rejects another user's Habit, deleting and logging nothing", async () => {
		const queries = useDb([[]]);
		await expect(undoCheckIn(OTHER_HABIT, DATE, USER)).rejects.toBeInstanceOf(
			HabitNotFoundError,
		);
		expect(ops(queries)).toEqual(["select habits"]);
		expect(logAction).not.toHaveBeenCalled();
	});

	it("logs a habit undo_check_in with the actor", async () => {
		useDb([[habit], [{ id: "c1" }]]);
		await undoCheckIn(HABIT_ID, DATE, USER, "agent", "claude");
		expect(logAction).toHaveBeenCalledWith(
			expect.objectContaining({
				entityId: HABIT_ID,
				entityType: "habit",
				actionType: "undo_check_in",
				actorId: USER,
				actorType: "agent",
				userId: USER,
				changes: { date: DATE },
				metadata: { title: "Meditate", tokenName: "claude" },
			}),
		);
	});

	it("logs a user actor by default", async () => {
		useDb([[habit], [{ id: "c1" }]]);
		await undoCheckIn(HABIT_ID, DATE, USER);
		expect(logAction).toHaveBeenCalledWith(
			expect.objectContaining({
				actionType: "undo_check_in",
				actorType: "user",
			}),
		);
	});
});

describe("readHabitStreaks", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	function days(from: number, to: number) {
		// Dec `from`..`to` 2026 as check-in rows for HABIT_ID.
		return Array.from({ length: to - from + 1 }, (_, i) => ({
			habitId: HABIT_ID,
			date: `2026-12-${String(from + i).padStart(2, "0")}`,
		}));
	}

	it("reads habits, Check-ins and Freeze periods, each scoped to the caller", async () => {
		const queries = useDb([[], [], []]);
		await readHabitStreaks(USER, DATE);
		expect(ops(queries)).toEqual([
			"select habits",
			"select habit_check_ins",
			"select habit_freeze_periods",
		]);
		for (const q of queries) expectScopedToUser(q);
	});

	it("computes Streak, Longest streak, today's state and the Check-in count", async () => {
		// 9..20 checked in, none on the 21st: pending, Streak 12.
		useDb([[{ id: HABIT_ID, status: "working" }], days(9, 20), []]);
		const result = await readHabitStreaks(USER, DATE);
		expect(result[HABIT_ID]).toEqual({
			streak: 12,
			longestStreak: 12,
			checkedInToday: false,
			checkInCount: 12,
		});
	});

	it("skips the Habit's own Freeze periods", async () => {
		useDb([
			[{ id: HABIT_ID, status: "working" }],
			[...days(1, 10)],
			[{ habitId: HABIT_ID, startDate: "2026-12-11", endDate: "2026-12-20" }],
		]);
		const result = await readHabitStreaks(USER, DATE);
		expect(result[HABIT_ID].streak).toBe(10);
	});

	it("does not mix up Habits", async () => {
		useDb([
			[
				{ id: HABIT_ID, status: "working" },
				{ id: OTHER_HABIT, status: "working" },
			],
			[...days(19, 20), { habitId: OTHER_HABIT, date: "2026-12-20" }],
			[],
		]);
		const result = await readHabitStreaks(USER, DATE);
		expect(result[HABIT_ID].streak).toBe(2);
		expect(result[OTHER_HABIT].streak).toBe(1);
		expect(result[OTHER_HABIT].checkInCount).toBe(1);
	});

	it("gives a Habit with no Check-ins zeros", async () => {
		useDb([[{ id: HABIT_ID, status: "working" }], [], []]);
		const result = await readHabitStreaks(USER, DATE);
		expect(result[HABIT_ID]).toEqual({
			streak: 0,
			longestStreak: 0,
			checkedInToday: false,
			checkInCount: 0,
		});
	});

	it("shows 0 for an Archived Habit and keeps its Longest streak", async () => {
		useDb([[{ id: HABIT_ID, status: "archived" }], days(9, 20), []]);
		const result = await readHabitStreaks(USER, DATE);
		expect(result[HABIT_ID]).toMatchObject({
			streak: 0,
			longestStreak: 12,
			checkInCount: 12,
		});
	});
});

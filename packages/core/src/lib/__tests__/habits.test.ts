import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRecordingDb, type RecordedQuery } from "./helpers/recording-db";

const h = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("../../db", () => ({ getDb: () => h.db }));
vi.mock("../actions", () => ({ logAction: vi.fn() }));

import { logAction } from "../actions";
import {
	createHabit,
	deleteHabit,
	GoalNotFoundError,
	HabitNotFoundError,
	HabitOrderMismatchError,
	readHabits,
	reorderHabits,
	updateHabit,
} from "../habits";

const USER = "user-123";
const HABIT_ID = "11111111-1111-4111-8111-111111111111";
const GOAL_ID = "22222222-2222-4222-8222-222222222222";

function habitRow(overrides: Record<string, unknown> = {}) {
	return {
		id: HABIT_ID,
		userId: USER,
		title: "Meditate",
		description: null,
		emoji: "🧘",
		status: "working",
		goalId: null,
		orderNum: 0,
		createdAt: new Date("2026-12-01T00:00:00Z"),
		updatedAt: new Date("2026-12-01T00:00:00Z"),
		...overrides,
	};
}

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

describe("habits storage", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	describe("readHabits", () => {
		it("reads only the caller's habits, in stored order", async () => {
			const queries = useDb([[habitRow(), habitRow({ id: "b", orderNum: 1 })]]);
			const result = await readHabits(USER);
			expect(queries).toHaveLength(1);
			expect(queries[0]).toMatchObject({ op: "select", table: "habits" });
			expectScopedToUser(queries[0]);
			expect(result.map((x) => x.orderNum)).toEqual([0, 1]);
			expect(result[0]).toMatchObject({ title: "Meditate", emoji: "🧘" });
		});

		it("reads the Habits in their saved order, then by creation", async () => {
			const queries = useDb([[]]);
			await readHabits(USER);
			expect(queries[0].orderBy).toBe(
				'"habits"."order_num" asc, "habits"."created_at" asc',
			);
		});
	});

	describe("reorderHabits", () => {
		const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
		const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
		const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
		const owned = [{ id: A }, { id: B }, { id: C }];
		const reordered = [
			habitRow({ id: C, orderNum: 0 }),
			habitRow({ id: A, orderNum: 1 }),
			habitRow({ id: B, orderNum: 2 }),
		];

		it("writes each Habit's position as its order, 0 to n-1", async () => {
			const queries = useDb([owned, [], [], [], reordered]);
			const result = await reorderHabits([C, A, B], USER);
			expect(ops(queries)).toEqual([
				"select habits",
				"update habits",
				"update habits",
				"update habits",
				"select habits",
			]);
			expect(queries.slice(1, 4).map((q) => q.values)).toEqual([
				{ orderNum: 0 },
				{ orderNum: 1 },
				{ orderNum: 2 },
			]);
			expect(queries.slice(1, 4).map((q) => q.params)).toEqual([
				expect.arrayContaining([C]),
				expect.arrayContaining([A]),
				expect.arrayContaining([B]),
			]);
			expect(result.map((h) => h.id)).toEqual([C, A, B]);
		});

		it("scopes the read and every order write to the caller", async () => {
			const queries = useDb([owned, [], [], [], reordered]);
			await reorderHabits([C, A, B], USER);
			expect(queries).toHaveLength(5);
			for (const q of queries) expectScopedToUser(q);
		});

		it("returns the Habits read back in their saved order", async () => {
			const queries = useDb([owned, [], [], [], reordered]);
			await reorderHabits([C, A, B], USER);
			expect(queries[4].orderBy).toBe(
				'"habits"."order_num" asc, "habits"."created_at" asc',
			);
		});

		it("refuses an order that names another user's Habit, and writes nothing", async () => {
			const queries = useDb([owned]);
			await expect(
				reorderHabits([A, B, "someone-elses"], USER),
			).rejects.toBeInstanceOf(HabitOrderMismatchError);
			expect(ops(queries)).toEqual(["select habits"]);
			expectScopedToUser(queries[0]);
		});

		it("refuses an order that leaves out one of the caller's Habits, and writes nothing", async () => {
			const queries = useDb([owned]);
			await expect(reorderHabits([A, B], USER)).rejects.toBeInstanceOf(
				HabitOrderMismatchError,
			);
			expect(ops(queries)).toEqual(["select habits"]);
		});

		it("refuses an order that repeats a Habit, and writes nothing", async () => {
			const queries = useDb([owned]);
			await expect(reorderHabits([A, A, B], USER)).rejects.toBeInstanceOf(
				HabitOrderMismatchError,
			);
			expect(ops(queries)).toEqual(["select habits"]);
		});

		it("puts a new Habit after every Habit in the saved order", async () => {
			// A reorder leaves the orders 0..2, so the next Habit gets 3.
			const queries = useDb([
				owned,
				[],
				[],
				[],
				reordered,
				[{ max: 2 }],
				[habitRow({ orderNum: 3 })],
			]);
			await reorderHabits([C, A, B], USER);
			await createHabit({ title: "Stretch", emoji: "🤸" }, USER);
			expectScopedToUser(queries[5]);
			expect(queries[6].values).toMatchObject({ orderNum: 3 });
		});
	});

	describe("createHabit", () => {
		it("starts Working and goes last in creation order", async () => {
			const queries = useDb([[{ max: 2 }], [habitRow({ orderNum: 3 })]]);
			const habit = await createHabit({ title: "Meditate", emoji: "🧘" }, USER);
			expect(ops(queries)).toEqual(["select habits", "insert habits"]);
			expectScopedToUser(queries[0]);
			expect(queries[1].values).toMatchObject({
				userId: USER,
				title: "Meditate",
				emoji: "🧘",
				status: "working",
				goalId: null,
				orderNum: 3,
			});
			expect(habit.orderNum).toBe(3);
		});

		it("gives the first habit order 0", async () => {
			const queries = useDb([[{ max: -1 }], [habitRow()]]);
			await createHabit({ title: "Meditate", emoji: "🧘" }, USER);
			expect(queries[1].values).toMatchObject({ orderNum: 0 });
		});

		it("looks up the Goal by id and owner before linking it", async () => {
			const queries = useDb([
				[{ id: GOAL_ID }],
				[{ max: 0 }],
				[habitRow({ goalId: GOAL_ID })],
			]);
			await createHabit(
				{ title: "Meditate", emoji: "🧘", goalId: GOAL_ID },
				USER,
			);
			expect(ops(queries)).toEqual([
				"select goals",
				"select habits",
				"insert habits",
			]);
			expectScopedToUser(queries[0]);
			expect(queries[0].params).toContain(GOAL_ID);
			expect(queries[2].values).toMatchObject({ goalId: GOAL_ID });
		});

		it("rejects another user's Goal and writes nothing", async () => {
			const queries = useDb([[]]);
			await expect(
				createHabit({ title: "Meditate", emoji: "🧘", goalId: GOAL_ID }, USER),
			).rejects.toBeInstanceOf(GoalNotFoundError);
			expect(ops(queries)).toEqual(["select goals"]);
			expect(logAction).not.toHaveBeenCalled();
		});

		it("logs a habit create with the actor", async () => {
			useDb([[{ max: -1 }], [habitRow()]]);
			await createHabit(
				{ title: "Meditate", emoji: "🧘" },
				USER,
				"agent",
				"claude",
			);
			expect(logAction).toHaveBeenCalledWith(
				expect.objectContaining({
					entityId: HABIT_ID,
					entityType: "habit",
					actionType: "create",
					actorId: USER,
					actorType: "agent",
					userId: USER,
					metadata: { title: "Meditate", tokenName: "claude" },
				}),
			);
		});
	});

	describe("updateHabit", () => {
		it("throws HabitNotFoundError for a missing or foreign Habit, with no writes", async () => {
			const queries = useDb([[]]);
			await expect(
				updateHabit(HABIT_ID, { title: "x" }, USER),
			).rejects.toBeInstanceOf(HabitNotFoundError);
			expect(ops(queries)).toEqual(["select habits"]);
			expectScopedToUser(queries[0]);
			expect(queries[0].params).toContain(HABIT_ID);
			expect(logAction).not.toHaveBeenCalled();
		});

		it("scopes every read and write to the caller", async () => {
			const queries = useDb([
				[habitRow({ status: "frozen" })],
				[habitRow()],
				[{ id: "p1", startDate: "2026-12-01" }],
			]);
			await updateHabit(
				HABIT_ID,
				{ title: "New", status: "working", localDate: "2026-12-20" },
				USER,
			);
			expect(queries.length).toBeGreaterThan(0);
			for (const q of queries) expectScopedToUser(q);
		});

		it("updates title, description and emoji", async () => {
			const queries = useDb([[habitRow()], [habitRow()]]);
			await updateHabit(
				HABIT_ID,
				{ title: "Read", description: "20 pages", emoji: "📚" },
				USER,
			);
			expect(ops(queries)).toEqual(["select habits", "update habits"]);
			expect(queries[1].values).toMatchObject({
				title: "Read",
				description: "20 pages",
				emoji: "📚",
			});
		});

		it("sets a Goal link after checking the caller owns the Goal", async () => {
			const queries = useDb([
				[habitRow()],
				[{ id: GOAL_ID }],
				[habitRow({ goalId: GOAL_ID })],
			]);
			await updateHabit(HABIT_ID, { goalId: GOAL_ID }, USER);
			expect(ops(queries)).toEqual([
				"select habits",
				"select goals",
				"update habits",
			]);
			expectScopedToUser(queries[1]);
			expect(queries[2].values).toMatchObject({ goalId: GOAL_ID });
		});

		it("changes the Goal link to another Goal", async () => {
			const other = "33333333-3333-4333-8333-333333333333";
			const queries = useDb([
				[habitRow({ goalId: GOAL_ID })],
				[{ id: other }],
				[habitRow({ goalId: other })],
			]);
			await updateHabit(HABIT_ID, { goalId: other }, USER);
			expect(queries[2].values).toMatchObject({ goalId: other });
		});

		it("clears the Goal link without a Goal lookup", async () => {
			const queries = useDb([[habitRow({ goalId: GOAL_ID })], [habitRow()]]);
			await updateHabit(HABIT_ID, { goalId: null }, USER);
			expect(ops(queries)).toEqual(["select habits", "update habits"]);
			expect(queries[1].values).toMatchObject({ goalId: null });
		});

		it("rejects another user's Goal with no update", async () => {
			const queries = useDb([[habitRow()], []]);
			await expect(
				updateHabit(HABIT_ID, { goalId: GOAL_ID }, USER),
			).rejects.toBeInstanceOf(GoalNotFoundError);
			expect(ops(queries)).toEqual(["select habits", "select goals"]);
			expect(logAction).not.toHaveBeenCalled();
		});

		it("requires localDate with a status", async () => {
			const queries = useDb([]);
			await expect(
				updateHabit(HABIT_ID, { status: "frozen" }, USER),
			).rejects.toThrow("localDate");
			expect(queries).toHaveLength(0);
		});

		describe("Freeze periods", () => {
			it("Working -> Frozen starts a period on the client's local date", async () => {
				// The server clock says 2030; the user's local date wins.
				vi.useFakeTimers();
				vi.setSystemTime(new Date("2030-01-01T12:00:00Z"));
				const queries = useDb([[habitRow()], [habitRow({ status: "frozen" })]]);
				await updateHabit(
					HABIT_ID,
					{ status: "frozen", localDate: "2026-12-20" },
					USER,
				);
				expect(ops(queries)).toEqual([
					"select habits",
					"update habits",
					"insert habit_freeze_periods",
				]);
				expect(queries[2].values).toMatchObject({
					habitId: HABIT_ID,
					userId: USER,
					startDate: "2026-12-20",
					endDate: null,
				});
				// localDate is not a column on habits.
				expect(queries[1].values).not.toHaveProperty("localDate");
				expect(queries[1].values).toMatchObject({ status: "frozen" });
			});

			it("Archived -> Frozen starts a period", async () => {
				const queries = useDb([
					[habitRow({ status: "archived" })],
					[habitRow({ status: "frozen" })],
				]);
				await updateHabit(
					HABIT_ID,
					{ status: "frozen", localDate: "2026-12-20" },
					USER,
				);
				expect(ops(queries)).toContain("insert habit_freeze_periods");
			});

			it.each([
				"working",
				"archived",
			] as const)("Frozen -> %s ends the open period on the local date", async (next) => {
				vi.useFakeTimers();
				vi.setSystemTime(new Date("2030-01-01T12:00:00Z"));
				const queries = useDb([
					[habitRow({ status: "frozen" })],
					[habitRow({ status: next })],
					[{ id: "p1", startDate: "2026-12-01" }],
				]);
				await updateHabit(
					HABIT_ID,
					{ status: next, localDate: "2026-12-20" },
					USER,
				);
				expect(ops(queries)).toEqual([
					"select habits",
					"update habits",
					"select habit_freeze_periods",
					"update habit_freeze_periods",
				]);
				// Only the open period is ended.
				expect(queries[2].where).toContain('"end_date" is null');
				expect(queries[3].values).toEqual({ endDate: "2026-12-20" });
				expect(queries[3].params).toContain("p1");
			});

			it("clamps the end date to the start date if the device date went backwards", async () => {
				const queries = useDb([
					[habitRow({ status: "frozen" })],
					[habitRow()],
					[{ id: "p1", startDate: "2026-12-25" }],
				]);
				await updateHabit(
					HABIT_ID,
					{ status: "working", localDate: "2026-12-20" },
					USER,
				);
				expect(queries[3].values).toEqual({ endDate: "2026-12-25" });
			});

			it("Working -> Archived does not touch Freeze periods", async () => {
				const queries = useDb([
					[habitRow()],
					[habitRow({ status: "archived" })],
				]);
				await updateHabit(
					HABIT_ID,
					{ status: "archived", localDate: "2026-12-20" },
					USER,
				);
				expect(ops(queries)).toEqual(["select habits", "update habits"]);
			});

			it("Frozen -> Frozen and edits without a status do not touch periods", async () => {
				let queries = useDb([
					[habitRow({ status: "frozen" })],
					[habitRow({ status: "frozen" })],
				]);
				await updateHabit(
					HABIT_ID,
					{ status: "frozen", localDate: "2026-12-20" },
					USER,
				);
				expect(ops(queries)).toEqual(["select habits", "update habits"]);

				queries = useDb([[habitRow()], [habitRow()]]);
				await updateHabit(HABIT_ID, { title: "x" }, USER);
				expect(ops(queries)).toEqual(["select habits", "update habits"]);
			});
		});

		it("logs a habit update without the local date, with actor", async () => {
			useDb([[habitRow()], [habitRow({ title: "Read" })]]);
			await updateHabit(HABIT_ID, { title: "Read" }, USER, "agent", "claude");
			expect(logAction).toHaveBeenCalledWith(
				expect.objectContaining({
					entityId: HABIT_ID,
					entityType: "habit",
					actionType: "update",
					actorType: "agent",
					changes: { title: "Read" },
					metadata: { title: "Read", tokenName: "claude" },
					userId: USER,
				}),
			);
		});
	});

	describe("deleteHabit", () => {
		it("deletes only the caller's Habit; periods go with it via FK cascade", async () => {
			const queries = useDb([[{ title: "Meditate" }], [], []]);
			await deleteHabit(HABIT_ID, USER);
			expect(ops(queries)).toEqual([
				"select habits",
				"delete habit_check_ins",
				"delete habits",
			]);
			for (const q of queries) {
				expectScopedToUser(q);
				expect(q.params).toContain(HABIT_ID);
			}
		});

		it("removes the Habit's Check-ins and reports how many", async () => {
			const queries = useDb([
				[{ title: "Meditate" }],
				[{ id: "c1" }, { id: "c2" }, { id: "c3" }],
				[],
			]);
			const result = await deleteHabit(HABIT_ID, USER);
			expect(result).toEqual({ checkInsRemoved: 3 });
			expect(queries[1].where).toContain('"habit_check_ins"."habit_id" = $');
		});

		it("reports zero when the Habit had no Check-ins", async () => {
			useDb([[{ title: "Meditate" }], [], []]);
			expect(await deleteHabit(HABIT_ID, USER)).toEqual({
				checkInsRemoved: 0,
			});
		});

		it("throws HabitNotFoundError and logs nothing for a missing or foreign Habit, deleting nothing", async () => {
			const queries = useDb([[]]);
			await expect(deleteHabit(HABIT_ID, USER)).rejects.toBeInstanceOf(
				HabitNotFoundError,
			);
			expect(ops(queries)).toEqual(["select habits"]);
			expect(logAction).not.toHaveBeenCalled();
		});

		it("logs a habit delete with the actor and the Check-ins removed", async () => {
			useDb([[{ title: "Meditate" }], [{ id: "c1" }], []]);
			await deleteHabit(HABIT_ID, USER, "agent", "claude");
			expect(logAction).toHaveBeenCalledWith(
				expect.objectContaining({
					entityId: HABIT_ID,
					entityType: "habit",
					actionType: "delete",
					actorType: "agent",
					changes: { checkInsRemoved: 1 },
					metadata: { title: "Meditate", tokenName: "claude" },
					userId: USER,
				}),
			);
		});
	});
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createRecordingDb,
	type RecordedQuery,
} from "../../../__tests__/helpers/recording-db";
import { computeStreak, streakForStatus } from "../../../streaks";

const h = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("../../../../db", () => ({ getDb: () => h.db }));
vi.mock("../../../actions", () => ({ logAction: vi.fn() }));

import { logAction } from "../../../actions";
import {
	habitTools,
	handleCheckIn,
	handleCreateHabit,
	handleDeleteHabit,
	handleListCheckIns,
	handleListHabits,
	handleUndoCheckIn,
	handleUpdateHabit,
} from "../habits";

const USER = "user-123";
const HABIT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_HABIT = "33333333-3333-4333-8333-333333333333";
const GOAL_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_GOAL = "44444444-4444-4444-8444-444444444444";

// 03:00 on 2026-12-22 in Bangkok, while UTC is still 2026-12-21.
const NOW = new Date("2026-12-21T20:00:00Z");
const BANGKOK_TODAY = "2026-12-22";

const agent = {
	user: {
		id: USER,
		name: "Test User",
		email: "test@example.com",
		emailVerified: true,
		image: null,
		createdAt: new Date(),
		updatedAt: new Date(),
	},
	actorType: "agent" as const,
	tokenName: "hermes",
};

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

const ops = (queries: RecordedQuery[]) =>
	queries.map((q) => `${q.op} ${q.table}`);

/** Every query filters by the token's user_id, or (an insert) writes it. */
function expectScopedToUser(q: RecordedQuery) {
	if (q.op === "insert") {
		expect(q.values, `insert ${q.table}`).toMatchObject({ userId: USER });
		return;
	}
	expect(q.where, `${q.op} ${q.table} has no WHERE`).toBeDefined();
	expect(q.where).toContain(`"${q.table}"."user_id" = $`);
	expect(q.params).toContain(USER);
}

const body = (r: { content: Array<{ text: string }> }) => {
	const t = r.content[0]?.text ?? "";
	try {
		return JSON.parse(t);
	} catch {
		return t;
	}
};
const text = (r: { content: Array<{ text: string }> }) => r.content[0].text;

function days(habitId: string, ...dates: string[]) {
	return dates.map((date) => ({ habitId, date }));
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.useFakeTimers();
	vi.setSystemTime(NOW);
	// Empty means the default, whatever the host sets.
	vi.stubEnv("FOCUS_TIMEZONE", "");
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
});

describe("Habit tool descriptions", () => {
	it("use the glossary words and say dates are local dates", () => {
		const all = habitTools.map((t) => t.description).join("\n");
		for (const word of [
			"Habit",
			"Check-in",
			"Streak",
			"Longest streak",
			"Freeze period",
		]) {
			expect(all).toContain(word);
		}
		for (const tool of habitTools) {
			if (
				tool.name === "focus_create_habit" ||
				tool.name === "focus_delete_habit"
			)
				continue;
			expect(tool.description, tool.name).toContain("local");
		}
	});
});

describe("focus_create_habit", () => {
	it("creates a Working Habit with a title and an emoji", async () => {
		const queries = useDb([[{ max: -1 }], [habitRow()]]);
		const result = await handleCreateHabit(
			{ title: "Meditate", emoji: "🧘" },
			agent,
		);
		expect(result.isError).toBeUndefined();
		expect(body(result)).toMatchObject({
			success: true,
			data: { title: "Meditate", status: "working" },
		});
		expect(queries[1].values).toMatchObject({ status: "working" });
	});

	it("creates a Habit last in the Habit order", async () => {
		const queries = useDb([[{ max: 4 }], [habitRow({ orderNum: 5 })]]);
		const result = await handleCreateHabit(
			{ title: "Meditate", emoji: "🧘" },
			agent,
		);
		expect(body(result).data.orderNum).toBe(5);
		expectScopedToUser(queries[0]);
		expect(queries[1].values).toMatchObject({ orderNum: 5 });
	});

	it("links a Goal and a description when given", async () => {
		const queries = useDb([[{ id: GOAL_ID }], [{ max: 0 }], [habitRow()]]);
		await handleCreateHabit(
			{
				title: "Meditate",
				emoji: "🧘",
				description: "Ten minutes",
				goalId: GOAL_ID,
			},
			agent,
		);
		expect(ops(queries)[0]).toBe("select goals");
		expect(queries[2].values).toMatchObject({
			goalId: GOAL_ID,
			description: "Ten minutes",
		});
	});

	it("rejects a Habit without a title", async () => {
		const queries = useDb([]);
		const result = await handleCreateHabit({ emoji: "🧘" } as never, agent);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("title");
		expect(queries).toEqual([]);
	});

	it("rejects a Habit without an emoji", async () => {
		const queries = useDb([]);
		const result = await handleCreateHabit(
			{ title: "Meditate" } as never,
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("emoji");
		expect(queries).toEqual([]);
	});

	it("rejects an emoji that is not one emoji", async () => {
		const result = await handleCreateHabit(
			{ title: "Meditate", emoji: "ab" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("single emoji");
	});

	it("rejects another user's Goal as Goal not found", async () => {
		const queries = useDb([[]]);
		const result = await handleCreateHabit(
			{ title: "Meditate", emoji: "🧘", goalId: GOAL_ID },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("Goal not found");
		expect(ops(queries)).toEqual(["select goals"]);
	});
});

describe("focus_update_habit", () => {
	it("updates title, description and emoji", async () => {
		const queries = useDb([[habitRow()], [habitRow({ title: "Read" })]]);
		const result = await handleUpdateHabit(
			{ id: HABIT_ID, title: "Read", description: "Daily", emoji: "📚" },
			agent,
		);
		expect(body(result)).toMatchObject({ success: true });
		expect(queries[1].values).toMatchObject({
			title: "Read",
			description: "Daily",
			emoji: "📚",
		});
	});

	it("sets a Goal link after checking the caller owns it", async () => {
		const queries = useDb([
			[habitRow()],
			[{ id: GOAL_ID }],
			[habitRow({ goalId: GOAL_ID })],
		]);
		await handleUpdateHabit({ id: HABIT_ID, goalId: GOAL_ID }, agent);
		expect(ops(queries)).toEqual([
			"select habits",
			"select goals",
			"update habits",
		]);
		expect(queries[2].values).toMatchObject({ goalId: GOAL_ID });
	});

	it("changes the Goal link", async () => {
		const queries = useDb([
			[habitRow({ goalId: GOAL_ID })],
			[{ id: OTHER_GOAL }],
			[habitRow({ goalId: OTHER_GOAL })],
		]);
		await handleUpdateHabit({ id: HABIT_ID, goalId: OTHER_GOAL }, agent);
		expect(queries[2].values).toMatchObject({ goalId: OTHER_GOAL });
	});

	it("clears the Goal link with null", async () => {
		const queries = useDb([[habitRow({ goalId: GOAL_ID })], [habitRow()]]);
		const result = await handleUpdateHabit(
			{ id: HABIT_ID, goalId: null },
			agent,
		);
		expect(result.isError).toBeUndefined();
		expect(ops(queries)).toEqual(["select habits", "update habits"]);
		expect(queries[1].values).toMatchObject({ goalId: null });
	});

	it("Working to Frozen starts a Freeze period on the given localDate", async () => {
		const queries = useDb([[habitRow()], [habitRow({ status: "frozen" })], []]);
		await handleUpdateHabit(
			{ id: HABIT_ID, status: "frozen", localDate: "2026-12-15" },
			agent,
		);
		expect(ops(queries)).toEqual([
			"select habits",
			"update habits",
			"insert habit_freeze_periods",
		]);
		expect(queries[2].values).toMatchObject({
			habitId: HABIT_ID,
			startDate: "2026-12-15",
			endDate: null,
		});
	});

	it("a status change without localDate records the Freeze period on today in Bangkok", async () => {
		const queries = useDb([[habitRow()], [habitRow({ status: "frozen" })], []]);
		await handleUpdateHabit({ id: HABIT_ID, status: "frozen" }, agent);
		expect(queries[2].values).toMatchObject({ startDate: BANGKOK_TODAY });
	});

	it("Frozen to Working ends the open Freeze period", async () => {
		const queries = useDb([
			[habitRow({ status: "frozen" })],
			[habitRow()],
			[{ id: "fp1", startDate: "2026-12-10", endDate: null }],
			[],
		]);
		await handleUpdateHabit({ id: HABIT_ID, status: "working" }, agent);
		expect(ops(queries)).toEqual([
			"select habits",
			"update habits",
			"select habit_freeze_periods",
			"update habit_freeze_periods",
		]);
		expect(queries[3].values).toEqual({ endDate: BANGKOK_TODAY });
	});

	it("an edit without a status touches no Freeze period", async () => {
		const queries = useDb([[habitRow()], [habitRow({ title: "x" })]]);
		await handleUpdateHabit({ id: HABIT_ID, title: "x" }, agent);
		expect(ops(queries)).toEqual(["select habits", "update habits"]);
	});

	it("rejects a malformed localDate", async () => {
		const queries = useDb([]);
		const result = await handleUpdateHabit(
			{ id: HABIT_ID, status: "frozen", localDate: "15/12/2026" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("localDate");
		expect(queries).toEqual([]);
	});

	it("rejects an unknown status", async () => {
		const result = await handleUpdateHabit(
			{ id: HABIT_ID, status: "done" as never },
			agent,
		);
		expect(result.isError).toBe(true);
	});

	it("reports another user's Habit as Habit not found, writing nothing", async () => {
		const queries = useDb([[]]);
		const result = await handleUpdateHabit(
			{ id: OTHER_HABIT, title: "x" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("Habit not found");
		expect(ops(queries)).toEqual(["select habits"]);
		expect(logAction).not.toHaveBeenCalled();
	});
});

describe("focus_delete_habit", () => {
	it("reports how many Check-ins the delete removed", async () => {
		useDb([
			[{ title: "Meditate" }],
			[{ id: "c1" }, { id: "c2" }, { id: "c3" }],
			[],
		]);
		const result = await handleDeleteHabit({ id: HABIT_ID }, agent);
		expect(body(result)).toEqual({
			success: true,
			id: HABIT_ID,
			checkInsRemoved: 3,
		});
	});

	it("reports another user's Habit as Habit not found, deleting nothing", async () => {
		const queries = useDb([[]]);
		const result = await handleDeleteHabit({ id: OTHER_HABIT }, agent);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("Habit not found");
		expect(ops(queries)).toEqual(["select habits"]);
		expect(logAction).not.toHaveBeenCalled();
	});
});

describe("focus_check_in", () => {
	const checkedIn = [[{ id: HABIT_ID, title: "Meditate" }], [{ id: "c1" }]];

	it("refuses a Check-in without a date", async () => {
		const queries = useDb([]);
		const result = await handleCheckIn({ habitId: HABIT_ID } as never, agent);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("date is required");
		expect(queries).toEqual([]);
	});

	it.each([
		"2026-1-5",
		"21/12/2026",
		"2026-02-30",
		"yesterday",
		"",
	])("refuses a Check-in with the malformed date %j", async (date) => {
		const queries = useDb([]);
		const result = await handleCheckIn({ habitId: HABIT_ID, date }, agent);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("YYYY-MM-DD");
		expect(queries).toEqual([]);
	});

	it("accepts a date that is today in Bangkok but tomorrow in UTC", async () => {
		const queries = useDb(checkedIn);
		const result = await handleCheckIn(
			{ habitId: HABIT_ID, date: BANGKOK_TODAY },
			agent,
		);
		expect(result.isError).toBeUndefined();
		expect(body(result)).toMatchObject({ success: true, created: true });
		expect(queries[1].values).toMatchObject({ date: BANGKOK_TODAY });
	});

	it("refuses Bangkok's tomorrow, naming the timezone", async () => {
		const queries = useDb(checkedIn);
		const result = await handleCheckIn(
			{ habitId: HABIT_ID, date: "2026-12-23" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain(
			"date 2026-12-23 is after today (2026-12-22 in Asia/Bangkok)",
		);
		expect(queries).toEqual([]);
		expect(logAction).not.toHaveBeenCalled();
	});

	it("judges the future by the configured timezone", async () => {
		vi.stubEnv("FOCUS_TIMEZONE", "America/Los_Angeles");
		const queries = useDb(checkedIn);
		const result = await handleCheckIn(
			{ habitId: HABIT_ID, date: BANGKOK_TODAY },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("2026-12-21 in America/Los_Angeles");
		expect(queries).toEqual([]);
	});

	it("fails clearly on an invalid FOCUS_TIMEZONE, running no query", async () => {
		vi.stubEnv("FOCUS_TIMEZONE", "Mars/Olympus");
		const queries = useDb(checkedIn);
		const result = await handleCheckIn(
			{ habitId: HABIT_ID, date: "2026-12-01" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain(
			'FOCUS_TIMEZONE "Mars/Olympus" is not a valid IANA timezone',
		);
		expect(queries).toEqual([]);
	});

	it("backfills a date before the Habit was created", async () => {
		const queries = useDb(checkedIn);
		const result = await handleCheckIn(
			{ habitId: HABIT_ID, date: "2019-01-01" },
			agent,
		);
		expect(result.isError).toBeUndefined();
		expect(queries[1].values).toMatchObject({ date: "2019-01-01" });
	});

	it("reports a repeat Check-in as created:false", async () => {
		useDb([[{ id: HABIT_ID, title: "Meditate" }], []]);
		const result = await handleCheckIn(
			{ habitId: HABIT_ID, date: "2026-12-01" },
			agent,
		);
		expect(body(result)).toMatchObject({ success: true, created: false });
		expect(logAction).not.toHaveBeenCalled();
	});

	it("reports another user's Habit as Habit not found, writing nothing", async () => {
		const queries = useDb([[]]);
		const result = await handleCheckIn(
			{ habitId: OTHER_HABIT, date: "2026-12-01" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("Habit not found");
		expect(ops(queries)).toEqual(["select habits"]);
		expect(logAction).not.toHaveBeenCalled();
	});
});

describe("focus_undo_check_in", () => {
	it("refuses an undo without a date", async () => {
		const queries = useDb([]);
		const result = await handleUndoCheckIn(
			{ habitId: HABIT_ID } as never,
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("date is required");
		expect(queries).toEqual([]);
	});

	it("refuses an undo with a malformed date", async () => {
		const result = await handleUndoCheckIn(
			{ habitId: HABIT_ID, date: "2026-1-5" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("YYYY-MM-DD");
	});

	it("refuses an undo after today in Bangkok, naming the timezone", async () => {
		const queries = useDb([
			[{ id: HABIT_ID, title: "Meditate" }],
			[{ id: "c1" }],
		]);
		const result = await handleUndoCheckIn(
			{ habitId: HABIT_ID, date: "2026-12-23" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("2026-12-22 in Asia/Bangkok");
		expect(queries).toEqual([]);
	});

	it("removes the Check-in on a past date", async () => {
		const queries = useDb([
			[{ id: HABIT_ID, title: "Meditate" }],
			[{ id: "c1" }],
		]);
		const result = await handleUndoCheckIn(
			{ habitId: HABIT_ID, date: "2026-12-01" },
			agent,
		);
		expect(body(result)).toMatchObject({ success: true, removed: true });
		expect(ops(queries)).toEqual(["select habits", "delete habit_check_ins"]);
	});

	it("reports another user's Habit as Habit not found, deleting nothing", async () => {
		const queries = useDb([[]]);
		const result = await handleUndoCheckIn(
			{ habitId: OTHER_HABIT, date: "2026-12-01" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(ops(queries)).toEqual(["select habits"]);
	});
});

describe("focus_list_habits", () => {
	const working = habitRow({ goalId: GOAL_ID, description: "Ten minutes" });
	const streakRows = (status = "working") => [{ id: HABIT_ID, status }];

	describe("the Habit order", () => {
		// Saved order Zen, Art, Meditate: neither by title nor by creation date.
		const ZEN = habitRow({
			id: "z",
			title: "Zen",
			orderNum: 0,
			createdAt: new Date("2026-12-03T00:00:00Z"),
		});
		const ART = habitRow({
			id: "a",
			title: "Art",
			orderNum: 1,
			status: "frozen",
			createdAt: new Date("2026-12-02T00:00:00Z"),
		});
		const MEDITATE = habitRow({ orderNum: 2 });
		const allStatuses = [
			{ id: "z", status: "working" },
			{ id: "a", status: "frozen" },
			{ id: HABIT_ID, status: "working" },
		];

		it("lists Habits in the saved order, with each orderNum", async () => {
			const queries = useDb([[ZEN, ART, MEDITATE], allStatuses, [], []]);
			const data = body(await handleListHabits({}, agent)).data;
			expect(data.map((x: { id: string }) => x.id)).toEqual([
				"z",
				"a",
				HABIT_ID,
			]);
			expect(data.map((x: { orderNum: number }) => x.orderNum)).toEqual([
				0, 1, 2,
			]);
			expect(queries[0].orderBy).toBe(
				'"habits"."order_num" asc, "habits"."created_at" asc',
			);
			expectScopedToUser(queries[0]);
		});

		it("keeps the saved order under a status filter", async () => {
			useDb([[ZEN, ART, MEDITATE], allStatuses, [], []]);
			const data = body(
				await handleListHabits({ status: ["working", "frozen"] }, agent),
			).data;
			expect(data.map((x: { id: string }) => x.id)).toEqual([
				"z",
				"a",
				HABIT_ID,
			]);
			useDb([[ZEN, ART, MEDITATE], allStatuses, [], []]);
			const working = body(
				await handleListHabits({ status: "working" }, agent),
			).data;
			expect(working.map((x: { id: string }) => x.id)).toEqual(["z", HABIT_ID]);
		});

		it("says in the tool description that Habits come in the user's order", () => {
			const list = habitTools.find((t) => t.name === "focus_list_habits");
			expect(list?.description).toContain("Habit order");
		});
	});

	it("computes the Streak as of today in Bangkok", async () => {
		// By UTC's date (12-21) this would be 2; by Bangkok's (12-22) it is 3.
		useDb([
			[working],
			streakRows(),
			days(HABIT_ID, "2026-12-20", "2026-12-21", "2026-12-22"),
			[],
		]);
		const result = await handleListHabits({}, agent);
		const data = body(result);
		expect(data.today).toBe(BANGKOK_TODAY);
		expect(data.timeZone).toBe("Asia/Bangkok");
		expect(data.data[0]).toMatchObject({ streak: 3, longestStreak: 3 });
	});

	it("lists each Habit's Streak and Longest streak from its Check-ins and Freeze periods", async () => {
		const checkIns = [
			"2026-12-01",
			"2026-12-02",
			"2026-12-03",
			"2026-12-20",
			"2026-12-21",
		];
		const freeze = [{ startDate: "2026-12-10", endDate: "2026-12-15" }];
		useDb([
			[working],
			streakRows(),
			days(HABIT_ID, ...checkIns),
			[{ habitId: HABIT_ID, ...freeze[0] }],
		]);
		const expected = streakForStatus(
			"working",
			computeStreak({
				checkIns,
				freezePeriods: freeze,
				vacations: [],
				today: BANGKOK_TODAY,
			}),
		);
		const result = await handleListHabits({}, agent);
		expect(body(result).data[0]).toMatchObject({
			id: HABIT_ID,
			title: "Meditate",
			description: "Ten minutes",
			emoji: "🧘",
			status: "working",
			goalId: GOAL_ID,
			orderNum: 0,
			streak: expected.streak,
			longestStreak: expected.longestStreak,
		});
		expect(expected.longestStreak).toBe(3);
	});

	it("skips Frozen days: a Streak survives a Freeze period", async () => {
		useDb([
			[working],
			streakRows(),
			days(HABIT_ID, "2026-12-08", "2026-12-09", "2026-12-20", "2026-12-21"),
			[{ habitId: HABIT_ID, startDate: "2026-12-10", endDate: "2026-12-19" }],
		]);
		expect(body(await handleListHabits({}, agent)).data[0]).toMatchObject({
			streak: 4,
			longestStreak: 4,
		});
	});

	it("keeps the Streak through a Vacation", async () => {
		// Checked in 2026-12-08..09, on Vacation 12-10..12-19, again 12-20..22.
		useDb([
			[working],
			streakRows(),
			days(HABIT_ID, "2026-12-08", "2026-12-09", "2026-12-20", "2026-12-21"),
			[],
			[{ startDate: "2026-12-10", endDate: "2026-12-19" }],
			[],
		]);
		expect(body(await handleListHabits({}, agent)).data[0]).toMatchObject({
			streak: 4,
			longestStreak: 4,
		});
	});

	describe("the Vacation covering today", () => {
		const vacationRow = (startDate: string, endDate: string) => ({
			id: "v1",
			userId: USER,
			title: "Chiang Mai",
			startDate,
			endDate,
			createdAt: new Date(),
			updatedAt: new Date(),
		});

		it("returns the Vacation covering today in Bangkok, though UTC is a day earlier", async () => {
			// Today is 2026-12-22 in Bangkok, 2026-12-21 in UTC.
			useDb([
				[working],
				streakRows(),
				[],
				[],
				[],
				[vacationRow("2026-12-22", "2026-12-30")],
			]);
			const result = body(await handleListHabits({}, agent));
			expect(result.vacation).toEqual({
				id: "v1",
				title: "Chiang Mai",
				startDate: "2026-12-22",
				endDate: "2026-12-30",
			});
		});

		it("returns vacation null when today is not in a Vacation", async () => {
			useDb([
				[working],
				streakRows(),
				[],
				[],
				[],
				[
					vacationRow("2026-12-10", "2026-12-21"),
					vacationRow("2026-12-23", "2026-12-25"),
				],
			]);
			expect(body(await handleListHabits({}, agent)).vacation).toBeNull();
		});

		it("returns vacation null when the user has no Vacation", async () => {
			useDb([[working], streakRows(), [], [], [], []]);
			expect(body(await handleListHabits({}, agent)).vacation).toBeNull();
		});

		it("asks for the Vacation covering today, scoped to the caller", async () => {
			const queries = useDb([[working], streakRows(), [], [], [], []]);
			await handleListHabits({}, agent);
			const last = queries[queries.length - 1];
			expect(`${last.op} ${last.table}`).toBe("select vacations");
			expectScopedToUser(last);
		});

		it("describes the vacation field", () => {
			const list = habitTools.find((t) => t.name === "focus_list_habits");
			expect(list?.description).toContain("vacation");
			expect(list?.description).toContain("Vacation");
		});
	});

	it("shows an Archived Habit's Streak as zero and keeps its Longest streak", async () => {
		useDb([
			[habitRow({ status: "archived" })],
			streakRows("archived"),
			days(HABIT_ID, "2026-12-19", "2026-12-20", "2026-12-21"),
			[],
		]);
		expect(body(await handleListHabits({}, agent)).data[0]).toMatchObject({
			status: "archived",
			streak: 0,
			longestStreak: 3,
		});
	});

	it("filters Habits by status", async () => {
		const frozen = habitRow({ id: OTHER_HABIT, status: "frozen", orderNum: 1 });
		useDb([
			[working, frozen],
			[
				{ id: HABIT_ID, status: "working" },
				{ id: OTHER_HABIT, status: "frozen" },
			],
			[],
			[],
		]);
		const result = await handleListHabits({ status: "frozen" }, agent);
		expect(body(result).data.map((x: { id: string }) => x.id)).toEqual([
			OTHER_HABIT,
		]);
	});

	it("filters by several statuses", async () => {
		const frozen = habitRow({ id: OTHER_HABIT, status: "frozen", orderNum: 1 });
		const archived = habitRow({ id: "x", status: "archived", orderNum: 2 });
		useDb([[working, frozen, archived], [], [], []]);
		const result = await handleListHabits(
			{ status: ["working", "frozen"] },
			agent,
		);
		expect(body(result).data).toHaveLength(2);
	});

	it("says whether a Check-in exists on the given date, leaving the Streak's date alone", async () => {
		const other = habitRow({ id: OTHER_HABIT, orderNum: 1 });
		const queries = useDb([
			[working, other],
			[
				{ id: HABIT_ID, status: "working" },
				{ id: OTHER_HABIT, status: "working" },
			],
			days(HABIT_ID, "2026-12-20", "2026-12-21", "2026-12-22"),
			[],
			[],
			days(HABIT_ID, "2026-12-01"),
			[],
		]);
		const result = await handleListHabits({ date: "2026-12-01" }, agent);
		const data = body(result).data;
		expect(data[0]).toMatchObject({ id: HABIT_ID, checkedIn: true, streak: 3 });
		expect(data[1]).toMatchObject({ id: OTHER_HABIT, checkedIn: false });
		// The date only narrows the extra read, not the Streak.
		expect(queries[5].params).toEqual(
			expect.arrayContaining(["2026-12-01", "2026-12-01"]),
		);
		expect(body(result).today).toBe(BANGKOK_TODAY);
	});

	it("lists a Habit without a description with description null", async () => {
		useDb([[habitRow()], streakRows(), [], []]);
		const listed = body(await handleListHabits({}, agent)).data[0];
		expect(listed).toHaveProperty("description", null);
	});

	it("leaves checkedIn out when no date is passed", async () => {
		useDb([[working], streakRows(), [], []]);
		expect(body(await handleListHabits({}, agent)).data[0]).not.toHaveProperty(
			"checkedIn",
		);
	});

	it("rejects a malformed date", async () => {
		const result = await handleListHabits({ date: "12/01" }, agent);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("YYYY-MM-DD");
	});
});

describe("focus_list_check_ins", () => {
	const range = { from: "2026-12-01", to: "2026-12-31" };

	it("returns every Check-in and overlapping Freeze period in the range", async () => {
		const checkIns = [
			...days(HABIT_ID, "2026-12-01"),
			...days(OTHER_HABIT, "2026-12-02"),
		];
		const freezePeriods = [
			{ habitId: HABIT_ID, startDate: "2026-11-20", endDate: "2026-12-03" },
			{ habitId: OTHER_HABIT, startDate: "2026-12-20", endDate: null },
		];
		const queries = useDb([checkIns, freezePeriods, []]);
		const result = await handleListCheckIns(range, agent);
		expect(body(result)).toEqual({
			success: true,
			checkIns,
			freezePeriods,
			vacations: [],
		});
		expect(ops(queries)).toEqual([
			"select habit_check_ins",
			"select habit_freeze_periods",
			"select vacations",
		]);
	});

	describe("Vacations", () => {
		const vacationRow = (id: string, startDate: string, endDate: string) => ({
			id,
			userId: USER,
			title: id === "v1" ? "Chiang Mai" : null,
			startDate,
			endDate,
			createdAt: new Date(),
			updatedAt: new Date(),
		});

		it("returns the Vacations overlapping the range as { id, title, startDate, endDate }", async () => {
			useDb([
				[],
				[],
				[
					vacationRow("v0", "2026-11-01", "2026-11-30"),
					vacationRow("v1", "2026-11-28", "2026-12-02"),
					vacationRow("v2", "2026-12-31", "2027-01-04"),
					vacationRow("v3", "2027-01-01", "2027-01-04"),
				],
			]);
			const result = body(await handleListCheckIns(range, agent));
			expect(result.vacations).toEqual([
				{
					id: "v1",
					title: "Chiang Mai",
					startDate: "2026-11-28",
					endDate: "2026-12-02",
				},
				{
					id: "v2",
					title: null,
					startDate: "2026-12-31",
					endDate: "2027-01-04",
				},
			]);
		});

		it("does not narrow Vacations by habitIds or status", async () => {
			const queries = useDb([
				[habitRow()],
				[],
				[],
				[vacationRow("v1", "2026-12-10", "2026-12-12")],
			]);
			const result = body(
				await handleListCheckIns(
					{ ...range, habitIds: [HABIT_ID], status: "working" },
					agent,
				),
			);
			expect(result.vacations).toHaveLength(1);
			const last = queries[queries.length - 1];
			expect(`${last.op} ${last.table}`).toBe("select vacations");
			expectScopedToUser(last);
			expect(last.where).not.toContain("habit_id");
		});

		it("says in the tool description that vacations apply to every Habit", () => {
			const list = habitTools.find((t) => t.name === "focus_list_check_ins");
			expect(list?.description).toContain("vacations");
			expect(list?.description).toContain("Vacation day");
		});
	});

	it("filters Check-ins and Freeze periods by Habit id", async () => {
		const queries = useDb([[habitRow()], days(HABIT_ID, "2026-12-01"), []]);
		const result = await handleListCheckIns(
			{ ...range, habitIds: [HABIT_ID] },
			agent,
		);
		expect(body(result).checkIns).toEqual(days(HABIT_ID, "2026-12-01"));
		expect(queries[1].where).toContain('"habit_check_ins"."habit_id" in');
		expect(queries[2].where).toContain('"habit_freeze_periods"."habit_id" in');
		expect(queries[1].params).toContain(HABIT_ID);
	});

	it("filters by Habit status", async () => {
		const frozen = habitRow({ id: OTHER_HABIT, status: "frozen" });
		const queries = useDb([[habitRow(), frozen], [], []]);
		await handleListCheckIns({ ...range, status: "frozen" }, agent);
		expect(queries[1].params).toContain(OTHER_HABIT);
		expect(queries[1].params).not.toContain(HABIT_ID);
	});

	it("refuses Habit ids that are not the user's", async () => {
		const queries = useDb([[habitRow()]]);
		const result = await handleListCheckIns(
			{ ...range, habitIds: [HABIT_ID, OTHER_HABIT] },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain(`Habit not found: ${OTHER_HABIT}`);
		expect(ops(queries)).toEqual(["select habits"]);
	});

	it("rejects List Check-ins without from or to", async () => {
		const queries = useDb([]);
		const noFrom = await handleListCheckIns({ to: range.to } as never, agent);
		const noTo = await handleListCheckIns({ from: range.from } as never, agent);
		expect(noFrom.isError).toBe(true);
		expect(text(noFrom)).toContain("from is required");
		expect(noTo.isError).toBe(true);
		expect(text(noTo)).toContain("to is required");
		expect(queries).toEqual([]);
	});

	it("rejects a malformed from or to", async () => {
		const queries = useDb([]);
		for (const bad of [
			{ from: "2026-12", to: range.to },
			{ from: range.from, to: "31/12/2026" },
		]) {
			const result = await handleListCheckIns(bad, agent);
			expect(result.isError).toBe(true);
			expect(text(result)).toContain("YYYY-MM-DD");
		}
		expect(queries).toEqual([]);
	});

	it("rejects from after to", async () => {
		const queries = useDb([]);
		const result = await handleListCheckIns(
			{ from: "2026-12-02", to: "2026-12-01" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("from must not be after to");
		expect(queries).toEqual([]);
	});

	it("rejects a range over 366 days", async () => {
		const queries = useDb([]);
		const result = await handleListCheckIns(
			{ from: "2026-01-01", to: "2027-01-02" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("range must not exceed 366 days");
		expect(queries).toEqual([]);
	});

	it("accepts exactly 366 days", async () => {
		useDb([[], []]);
		const result = await handleListCheckIns(
			{ from: "2024-01-01", to: "2024-12-31" },
			agent,
		);
		expect(result.isError).toBeUndefined();
	});
});

describe("agent actions are logged", () => {
	it("logs create, update, delete, Check-in and undo with actor type agent and entity type habit", async () => {
		useDb([[{ max: -1 }], [habitRow()]]);
		await handleCreateHabit({ title: "Meditate", emoji: "🧘" }, agent);
		useDb([[habitRow()], [habitRow({ title: "Read" })]]);
		await handleUpdateHabit({ id: HABIT_ID, title: "Read" }, agent);
		useDb([[{ id: HABIT_ID, title: "Meditate" }], [{ id: "c1" }]]);
		await handleCheckIn({ habitId: HABIT_ID, date: "2026-12-01" }, agent);
		useDb([[{ id: HABIT_ID, title: "Meditate" }], [{ id: "c1" }]]);
		await handleUndoCheckIn({ habitId: HABIT_ID, date: "2026-12-01" }, agent);
		useDb([[{ title: "Meditate" }], [], []]);
		await handleDeleteHabit({ id: HABIT_ID }, agent);

		const logged = vi.mocked(logAction).mock.calls.map(([a]) => a);
		expect(logged.map((a) => a.actionType)).toEqual([
			"create",
			"update",
			"check_in",
			"undo_check_in",
			"delete",
		]);
		for (const entry of logged) {
			expect(entry).toMatchObject({
				actorType: "agent",
				entityType: "habit",
				userId: USER,
				metadata: expect.objectContaining({ tokenName: "hermes" }),
			});
		}
	});
});

describe("every Habit tool is scoped to the token's user", () => {
	const cases: Array<[string, () => Promise<unknown>, unknown[]]> = [
		[
			"focus_list_habits",
			() => handleListHabits({ date: "2026-12-01" }, agent),
			[[habitRow()], [{ id: HABIT_ID, status: "working" }], [], [], [], [], []],
		],
		[
			"focus_create_habit",
			() =>
				handleCreateHabit({ title: "x", emoji: "🧘", goalId: GOAL_ID }, agent),
			[[{ id: GOAL_ID }], [{ max: -1 }], [habitRow()]],
		],
		[
			"focus_update_habit",
			() =>
				handleUpdateHabit(
					{ id: HABIT_ID, goalId: GOAL_ID, status: "frozen" },
					agent,
				),
			[[habitRow()], [{ id: GOAL_ID }], [habitRow()], []],
		],
		[
			"focus_delete_habit",
			() => handleDeleteHabit({ id: HABIT_ID }, agent),
			[[{ title: "x" }], [{ id: "c1" }], []],
		],
		[
			"focus_check_in",
			() => handleCheckIn({ habitId: HABIT_ID, date: "2026-12-01" }, agent),
			[[{ id: HABIT_ID, title: "x" }], [{ id: "c1" }]],
		],
		[
			"focus_undo_check_in",
			() => handleUndoCheckIn({ habitId: HABIT_ID, date: "2026-12-01" }, agent),
			[[{ id: HABIT_ID, title: "x" }], [{ id: "c1" }]],
		],
		[
			"focus_list_check_ins (all Habits)",
			() => handleListCheckIns({ from: "2026-12-01", to: "2026-12-31" }, agent),
			[[], []],
		],
		[
			"focus_list_check_ins (filtered)",
			() =>
				handleListCheckIns(
					{ from: "2026-12-01", to: "2026-12-31", habitIds: [HABIT_ID] },
					agent,
				),
			[[habitRow()], [], []],
		],
	];

	it.each(cases)("%s", async (_name, run, results) => {
		const queries = useDb(results);
		const result = (await run()) as { isError?: boolean };
		expect(result.isError).toBeUndefined();
		expect(queries.length).toBeGreaterThan(0);
		for (const q of queries) expectScopedToUser(q);
	});
});

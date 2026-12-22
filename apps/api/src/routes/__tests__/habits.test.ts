import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
	const defaultAuth = {
		user: {
			id: "user-123",
			name: "",
			email: "a@b.c",
			emailVerified: true,
			image: null,
			createdAt: new Date(),
			updatedAt: new Date(),
		},
		actorType: "user" as const,
		tokenName: "web",
	};
	const state: {
		auth: {
			user: typeof defaultAuth.user;
			actorType: "user" | "agent";
			tokenName?: string;
		} | null;
	} = { auth: defaultAuth };
	return {
		state,
		defaultAuth,
		habits: {
			readHabits: vi.fn(),
			createHabit: vi.fn(),
			updateHabit: vi.fn(),
			deleteHabit: vi.fn(),
			reorderHabits: vi.fn(),
		},
		checkIns: {
			checkIn: vi.fn(),
			undoCheckIn: vi.fn(),
			readHabitStreaks: vi.fn(),
			readCheckIns: vi.fn(),
		},
	};
});

vi.mock("../../auth-context", () => ({
	requireAuth: async (c: any, next: any) => {
		if (!h.state.auth) return c.json({ error: "Unauthorized" }, 401);
		c.set("auth", h.state.auth);
		await next();
	},
	getAuthenticatedUser: async () => h.state.auth,
}));

// Keep the real error classes; replace only the storage functions.
vi.mock("@focus/core/habits", async () => {
	const actual =
		await vi.importActual<typeof import("@focus/core/habits")>(
			"@focus/core/habits",
		);
	return { ...actual, ...h.habits };
});

// Keep the real FutureCheckInDateError; replace only the storage functions.
vi.mock("@focus/core/check-ins", async () => {
	const actual = await vi.importActual<typeof import("@focus/core/check-ins")>(
		"@focus/core/check-ins",
	);
	return { ...actual, ...h.checkIns };
});

const { GoalNotFoundError, HabitNotFoundError, HabitOrderMismatchError } =
	await import("@focus/core/habits");
const { FutureCheckInDateError } = await import("@focus/core/check-ins");
const { habitsRouter } = await import("../habits");
const app = new Hono().route("/api/habits", habitsRouter);

const HABIT_ID = "11111111-1111-4111-8111-111111111111";
const GOAL_ID = "22222222-2222-4222-8222-222222222222";
const TODAY = "2026-12-21";

const send = (method: string, body?: unknown, path = "/api/habits") =>
	app.request(path, {
		method,
		headers: { "Content-Type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});

describe("Habits API (Hono)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		h.state.auth = h.defaultAuth;
	});

	describe("authentication", () => {
		it.each([
			["GET", undefined, "/api/habits"],
			["POST", { title: "Meditate", emoji: "🧘" }, "/api/habits"],
			["PUT", { id: HABIT_ID, title: "x" }, "/api/habits"],
			["DELETE", undefined, `/api/habits?id=${HABIT_ID}`],
			["PUT", { ids: [HABIT_ID] }, "/api/habits/order"],
			["GET", undefined, `/api/habits/streaks?today=${TODAY}`],
			[
				"POST",
				{ habitId: HABIT_ID, date: TODAY, today: TODAY },
				"/api/habits/check-ins",
			],
			[
				"DELETE",
				undefined,
				`/api/habits/check-ins?habitId=${HABIT_ID}&date=${TODAY}&today=${TODAY}`,
			],
			["GET", undefined, "/api/habits/check-ins?from=2026-12-01&to=2026-12-31"],
		])("%s %#: returns 401 when not authenticated", async (method, body, path) => {
			h.state.auth = null;
			const res = await send(method, body, path);
			expect(res.status).toBe(401);
			for (const fn of [
				...Object.values(h.habits),
				...Object.values(h.checkIns),
			])
				expect(fn).not.toHaveBeenCalled();
		});
	});

	describe("GET /api/habits", () => {
		it("lists the authenticated user's habits", async () => {
			h.habits.readHabits.mockResolvedValueOnce([
				{ id: HABIT_ID, title: "Meditate", emoji: "🧘", status: "working" },
			]);
			const res = await send("GET");
			expect(res.status).toBe(200);
			expect(h.habits.readHabits).toHaveBeenCalledWith("user-123");
			expect(((await res.json()) as any).habits).toHaveLength(1);
		});
	});

	describe("POST /api/habits", () => {
		it("creates a habit with a flag emoji", async () => {
			h.habits.createHabit.mockResolvedValueOnce({ id: HABIT_ID });
			const res = await send("POST", { title: "Japanese", emoji: "🇯🇵" });
			expect(res.status).toBe(201);
			expect(h.habits.createHabit.mock.calls[0][0]).toEqual({
				title: "Japanese",
				emoji: "🇯🇵",
			});
		});

		it("creates a habit and passes the actor through", async () => {
			h.habits.createHabit.mockResolvedValueOnce({
				id: HABIT_ID,
				title: "Meditate",
				emoji: "🧘",
				status: "working",
			});
			const res = await send("POST", {
				title: "Meditate",
				emoji: "🧘",
				description: "10 minutes",
				goalId: GOAL_ID,
			});
			expect(res.status).toBe(201);
			expect(((await res.json()) as any).habit.id).toBe(HABIT_ID);
			expect(h.habits.createHabit).toHaveBeenCalledWith(
				{
					title: "Meditate",
					emoji: "🧘",
					description: "10 minutes",
					goalId: GOAL_ID,
				},
				"user-123",
				"user",
				"web",
			);
		});

		it("records an agent actor for bearer-token callers", async () => {
			h.state.auth = {
				...h.defaultAuth,
				actorType: "agent",
				tokenName: "claude",
			};
			h.habits.createHabit.mockResolvedValueOnce({ id: HABIT_ID });
			await send("POST", { title: "Meditate", emoji: "🧘" });
			expect(h.habits.createHabit.mock.calls[0].slice(1)).toEqual([
				"user-123",
				"agent",
				"claude",
			]);
		});

		it.each([
			["no title", { emoji: "🧘" }],
			["blank title", { title: "   ", emoji: "🧘" }],
			["no emoji", { title: "Meditate" }],
			["empty emoji", { title: "Meditate", emoji: "" }],
			["not an emoji", { title: "Meditate", emoji: "ab" }],
			["two emoji", { title: "Meditate", emoji: "🧘🧘" }],
			["empty body", {}],
		])("rejects %s with 400 and creates nothing", async (_name, body) => {
			const res = await send("POST", body);
			expect(res.status).toBe(400);
			expect(h.habits.createHabit).not.toHaveBeenCalled();
		});

		it("rejects an unparseable body with 400", async () => {
			const res = await app.request("/api/habits", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: "{not json",
			});
			expect(res.status).toBe(400);
		});

		it("ignores userId and status in the body", async () => {
			h.habits.createHabit.mockResolvedValueOnce({ id: HABIT_ID });
			await send("POST", {
				title: "Meditate",
				emoji: "🧘",
				userId: "someone-else",
				status: "frozen",
			});
			const [input, userId] = h.habits.createHabit.mock.calls[0];
			expect(userId).toBe("user-123");
			expect(input).toEqual({ title: "Meditate", emoji: "🧘" });
		});

		it("rejects another user's Goal with 400", async () => {
			h.habits.createHabit.mockRejectedValueOnce(new GoalNotFoundError());
			const res = await send("POST", {
				title: "Meditate",
				emoji: "🧘",
				goalId: GOAL_ID,
			});
			expect(res.status).toBe(400);
			expect(((await res.json()) as any).error).toBe("Goal not found");
		});
	});

	describe("PUT /api/habits", () => {
		it("updates title, description, emoji and Goal link", async () => {
			h.habits.updateHabit.mockResolvedValueOnce({ id: HABIT_ID });
			const res = await send("PUT", {
				id: HABIT_ID,
				title: "Read",
				description: "20 pages",
				emoji: "📚",
				goalId: GOAL_ID,
			});
			expect(res.status).toBe(200);
			expect(h.habits.updateHabit).toHaveBeenCalledWith(
				HABIT_ID,
				{
					title: "Read",
					description: "20 pages",
					emoji: "📚",
					goalId: GOAL_ID,
				},
				"user-123",
				"user",
				"web",
			);
		});

		it("clears the Goal link with goalId null", async () => {
			h.habits.updateHabit.mockResolvedValueOnce({ id: HABIT_ID });
			const res = await send("PUT", { id: HABIT_ID, goalId: null });
			expect(res.status).toBe(200);
			expect(h.habits.updateHabit.mock.calls[0][1]).toEqual({ goalId: null });
		});

		it("passes a status change with the user's local date", async () => {
			h.habits.updateHabit.mockResolvedValueOnce({ id: HABIT_ID });
			const res = await send("PUT", {
				id: HABIT_ID,
				status: "frozen",
				localDate: "2026-12-20",
			});
			expect(res.status).toBe(200);
			expect(h.habits.updateHabit.mock.calls[0][1]).toEqual({
				status: "frozen",
				localDate: "2026-12-20",
			});
		});

		it.each([
			["status without localDate", { status: "frozen" }],
			[
				"an impossible localDate",
				{ status: "frozen", localDate: "2026-13-01" },
			],
			["a malformed localDate", { status: "frozen", localDate: "20/12/2026" }],
			["Complete status", { status: "complete", localDate: "2026-12-20" }],
			["a blank title", { title: "" }],
			["a non-emoji", { emoji: "x" }],
			["a non-uuid goalId", { goalId: "nope" }],
		])("rejects %s with 400", async (_name, body) => {
			const res = await send("PUT", { id: HABIT_ID, ...body });
			expect(res.status).toBe(400);
			expect(h.habits.updateHabit).not.toHaveBeenCalled();
		});

		it("requires an id", async () => {
			const res = await send("PUT", { title: "x" });
			expect(res.status).toBe(400);
			expect(h.habits.updateHabit).not.toHaveBeenCalled();
		});

		it("returns 404 for a Habit that is missing or belongs to another user", async () => {
			h.habits.updateHabit.mockRejectedValueOnce(new HabitNotFoundError());
			const res = await send("PUT", { id: HABIT_ID, title: "x" });
			expect(res.status).toBe(404);
			// Always scoped to the authenticated user.
			expect(h.habits.updateHabit.mock.calls[0][2]).toBe("user-123");
		});

		it("rejects another user's Goal with 400", async () => {
			h.habits.updateHabit.mockRejectedValueOnce(new GoalNotFoundError());
			const res = await send("PUT", { id: HABIT_ID, goalId: GOAL_ID });
			expect(res.status).toBe(400);
			expect(((await res.json()) as any).error).toBe("Goal not found");
		});
	});

	describe("PUT /api/habits/order", () => {
		const OTHER_ID = "33333333-3333-4333-8333-333333333333";
		const order = (body: unknown) => send("PUT", body, "/api/habits/order");

		it("saves the order for the signed-in user and returns the Habits in it", async () => {
			const saved = [
				{ id: OTHER_ID, orderNum: 0 },
				{ id: HABIT_ID, orderNum: 1 },
			];
			h.habits.reorderHabits.mockResolvedValueOnce(saved);
			const res = await order({ ids: [OTHER_ID, HABIT_ID] });
			expect(res.status).toBe(200);
			expect(h.habits.reorderHabits).toHaveBeenCalledWith(
				[OTHER_ID, HABIT_ID],
				"user-123",
			);
			expect(((await res.json()) as any).habits).toEqual(saved);
		});

		it("takes the user from the session, never from the body", async () => {
			h.habits.reorderHabits.mockResolvedValueOnce([]);
			await order({ ids: [HABIT_ID], userId: "someone-else" });
			expect(h.habits.reorderHabits).toHaveBeenCalledWith(
				[HABIT_ID],
				"user-123",
			);
		});

		it.each([
			["no ids", {}],
			["empty ids", { ids: [] }],
			["ids that are not a list", { ids: HABIT_ID }],
			["a blank id", { ids: [""] }],
			["a repeated id", { ids: [HABIT_ID, HABIT_ID] }],
			["a non-string id", { ids: [1] }],
		])("rejects %s with 400 and writes nothing", async (_name, body) => {
			const res = await order(body);
			expect(res.status).toBe(400);
			expect(h.habits.reorderHabits).not.toHaveBeenCalled();
		});

		it("rejects an unparseable body with 400", async () => {
			const res = await app.request("/api/habits/order", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: "{not json",
			});
			expect(res.status).toBe(400);
			expect(h.habits.reorderHabits).not.toHaveBeenCalled();
		});

		it("answers 409 when the order does not match the user's Habits", async () => {
			h.habits.reorderHabits.mockRejectedValueOnce(
				new HabitOrderMismatchError(),
			);
			const res = await order({ ids: [HABIT_ID] });
			expect(res.status).toBe(409);
			expect(((await res.json()) as any).error).toBe(
				"Habit order is out of date",
			);
		});

		it("answers 500 on an unexpected error", async () => {
			const spy = vi.spyOn(console, "error").mockImplementation(() => {});
			h.habits.reorderHabits.mockRejectedValueOnce(new Error("db down"));
			const res = await order({ ids: [HABIT_ID] });
			expect(res.status).toBe(500);
			spy.mockRestore();
		});
	});

	describe("DELETE /api/habits", () => {
		it("deletes the habit for the authenticated user", async () => {
			h.habits.deleteHabit.mockResolvedValueOnce(undefined);
			const res = await send("DELETE", undefined, `/api/habits?id=${HABIT_ID}`);
			expect(res.status).toBe(200);
			expect(h.habits.deleteHabit).toHaveBeenCalledWith(
				HABIT_ID,
				"user-123",
				"user",
				"web",
			);
		});

		it("requires an id", async () => {
			const res = await send("DELETE");
			expect(res.status).toBe(400);
			expect(h.habits.deleteHabit).not.toHaveBeenCalled();
		});

		it("returns 404 for a Habit that is missing or belongs to another user", async () => {
			h.habits.deleteHabit.mockRejectedValueOnce(new HabitNotFoundError());
			const res = await send("DELETE", undefined, `/api/habits?id=${HABIT_ID}`);
			expect(res.status).toBe(404);
		});
	});

	describe("GET /api/habits/streaks", () => {
		it("returns the streaks for the authenticated user and the client's local date", async () => {
			const streaks = {
				[HABIT_ID]: {
					streak: 12,
					longestStreak: 20,
					checkedInToday: false,
					checkInCount: 40,
				},
			};
			h.checkIns.readHabitStreaks.mockResolvedValueOnce(streaks);
			const res = await send(
				"GET",
				undefined,
				`/api/habits/streaks?today=${TODAY}`,
			);
			expect(res.status).toBe(200);
			expect(((await res.json()) as any).streaks).toEqual(streaks);
			expect(h.checkIns.readHabitStreaks).toHaveBeenCalledWith(
				"user-123",
				TODAY,
			);
		});

		it.each([
			["missing", "/api/habits/streaks"],
			["malformed", "/api/habits/streaks?today=21/12/2026"],
			["impossible", "/api/habits/streaks?today=2026-13-01"],
		])("rejects a %s today with 400 (the server has no clock of its own)", async (_n, path) => {
			const res = await send("GET", undefined, path);
			expect(res.status).toBe(400);
			expect(h.checkIns.readHabitStreaks).not.toHaveBeenCalled();
		});
	});

	describe("GET /api/habits/check-ins", () => {
		const get = (query: string) =>
			send("GET", undefined, `/api/habits/check-ins${query}`);

		it("returns the authenticated user's Check-ins for the date range", async () => {
			const checkIns = [{ habitId: HABIT_ID, date: "2026-12-02" }];
			h.checkIns.readCheckIns.mockResolvedValueOnce(checkIns);
			const res = await get("?from=2026-12-01&to=2026-12-31");
			expect(res.status).toBe(200);
			expect(((await res.json()) as any).checkIns).toEqual(checkIns);
			expect(h.checkIns.readCheckIns).toHaveBeenCalledWith("user-123", {
				from: "2026-12-01",
				to: "2026-12-31",
			});
		});

		it("accepts a full six-week calendar grid", async () => {
			h.checkIns.readCheckIns.mockResolvedValueOnce([]);
			const res = await get("?from=2026-11-30&to=2027-01-10");
			expect(res.status).toBe(200);
		});

		it.each([
			["no params", ""],
			["no to", "?from=2026-12-01"],
			["no from", "?to=2026-12-31"],
			["a malformed date", "?from=1/12/2026&to=2026-12-31"],
			["an inverted range", "?from=2026-12-31&to=2026-12-01"],
			["a range over 42 days", "?from=2026-01-01&to=2026-12-31"],
		])("rejects %s with 400 and reads nothing", async (_n, query) => {
			const res = await get(query);
			expect(res.status).toBe(400);
			expect(h.checkIns.readCheckIns).not.toHaveBeenCalled();
		});
	});

	describe("POST /api/habits/check-ins", () => {
		const post = (body: unknown) => send("POST", body, "/api/habits/check-ins");

		it("creates a Check-in for the authenticated user and passes the actor through", async () => {
			h.checkIns.checkIn.mockResolvedValueOnce({ created: true });
			const res = await post({ habitId: HABIT_ID, date: TODAY, today: TODAY });
			expect(res.status).toBe(201);
			expect(h.checkIns.checkIn).toHaveBeenCalledWith(
				HABIT_ID,
				{ date: TODAY, today: TODAY },
				"user-123",
				"user",
				"web",
			);
		});

		it("returns 200 when that date was already checked in", async () => {
			h.checkIns.checkIn.mockResolvedValueOnce({ created: false });
			const res = await post({ habitId: HABIT_ID, date: TODAY, today: TODAY });
			expect(res.status).toBe(200);
			expect(((await res.json()) as any).created).toBe(false);
		});

		it("records an agent actor for bearer-token callers", async () => {
			h.state.auth = {
				...h.defaultAuth,
				actorType: "agent",
				tokenName: "claude",
			};
			h.checkIns.checkIn.mockResolvedValueOnce({ created: true });
			await post({ habitId: HABIT_ID, date: TODAY, today: TODAY });
			expect(h.checkIns.checkIn.mock.calls[0].slice(2)).toEqual([
				"user-123",
				"agent",
				"claude",
			]);
		});

		it("ignores a userId in the body", async () => {
			h.checkIns.checkIn.mockResolvedValueOnce({ created: true });
			await post({
				habitId: HABIT_ID,
				date: TODAY,
				today: TODAY,
				userId: "someone-else",
			});
			expect(h.checkIns.checkIn.mock.calls[0][2]).toBe("user-123");
		});

		it("passes a backfilled past date through, judged against the client's today", async () => {
			h.checkIns.checkIn.mockResolvedValueOnce({ created: true });
			const res = await post({
				habitId: HABIT_ID,
				date: "2019-01-01",
				today: TODAY,
			});
			expect(res.status).toBe(201);
			expect(h.checkIns.checkIn.mock.calls[0][1]).toEqual({
				date: "2019-01-01",
				today: TODAY,
			});
		});

		it("refuses a future date with 400", async () => {
			h.checkIns.checkIn.mockRejectedValueOnce(new FutureCheckInDateError());
			const res = await post({
				habitId: HABIT_ID,
				date: "2026-12-22",
				today: TODAY,
			});
			expect(res.status).toBe(400);
			expect(((await res.json()) as any).error).toBe(
				"date must not be after today",
			);
		});

		it.each([
			["no date", { habitId: HABIT_ID, today: TODAY }],
			["no habitId", { date: TODAY, today: TODAY }],
			[
				"no today (the server has no clock of its own)",
				{ habitId: HABIT_ID, date: TODAY },
			],
			[
				"a timestamp instead of a date",
				{ habitId: HABIT_ID, date: `${TODAY}T09:00:00Z`, today: TODAY },
			],
			[
				"an impossible date",
				{ habitId: HABIT_ID, date: "2026-02-31", today: TODAY },
			],
			[
				"a malformed today",
				{ habitId: HABIT_ID, date: TODAY, today: "21/12/2026" },
			],
			["empty body", {}],
		])("rejects %s with 400 and writes nothing", async (_n, body) => {
			const res = await post(body);
			expect(res.status).toBe(400);
			expect(h.checkIns.checkIn).not.toHaveBeenCalled();
		});

		it("returns 404 for a Habit that is missing or belongs to another user", async () => {
			h.checkIns.checkIn.mockRejectedValueOnce(new HabitNotFoundError());
			const res = await post({ habitId: HABIT_ID, date: TODAY, today: TODAY });
			expect(res.status).toBe(404);
			expect(h.checkIns.checkIn.mock.calls[0][2]).toBe("user-123");
		});
	});

	describe("DELETE /api/habits/check-ins", () => {
		const del = (query: string) =>
			send("DELETE", undefined, `/api/habits/check-ins${query}`);

		it("undoes the Check-in for the authenticated user and passes the actor through", async () => {
			h.checkIns.undoCheckIn.mockResolvedValueOnce({ removed: true });
			const res = await del(
				`?habitId=${HABIT_ID}&date=${TODAY}&today=${TODAY}`,
			);
			expect(res.status).toBe(200);
			expect(((await res.json()) as any).removed).toBe(true);
			expect(h.checkIns.undoCheckIn).toHaveBeenCalledWith(
				HABIT_ID,
				{ date: TODAY, today: TODAY },
				"user-123",
				"user",
				"web",
			);
		});

		it("records an agent actor for bearer-token callers", async () => {
			h.state.auth = {
				...h.defaultAuth,
				actorType: "agent",
				tokenName: "claude",
			};
			h.checkIns.undoCheckIn.mockResolvedValueOnce({ removed: true });
			await del(`?habitId=${HABIT_ID}&date=${TODAY}&today=${TODAY}`);
			expect(h.checkIns.undoCheckIn.mock.calls[0].slice(2)).toEqual([
				"user-123",
				"agent",
				"claude",
			]);
		});

		it("refuses a future date with 400", async () => {
			h.checkIns.undoCheckIn.mockRejectedValueOnce(
				new FutureCheckInDateError(),
			);
			const res = await del(
				`?habitId=${HABIT_ID}&date=2026-12-22&today=${TODAY}`,
			);
			expect(res.status).toBe(400);
			expect(((await res.json()) as any).error).toBe(
				"date must not be after today",
			);
		});

		it.each([
			["no params", ""],
			["no date", `?habitId=${HABIT_ID}&today=${TODAY}`],
			["no habitId", `?date=${TODAY}&today=${TODAY}`],
			["no today", `?habitId=${HABIT_ID}&date=${TODAY}`],
			[
				"a malformed date",
				`?habitId=${HABIT_ID}&date=21-12-2026&today=${TODAY}`,
			],
		])("rejects %s with 400", async (_n, query) => {
			const res = await del(query);
			expect(res.status).toBe(400);
			expect(h.checkIns.undoCheckIn).not.toHaveBeenCalled();
		});

		it("returns 404 for a Habit that is missing or belongs to another user", async () => {
			h.checkIns.undoCheckIn.mockRejectedValueOnce(new HabitNotFoundError());
			const res = await del(
				`?habitId=${HABIT_ID}&date=${TODAY}&today=${TODAY}`,
			);
			expect(res.status).toBe(404);
		});
	});
});

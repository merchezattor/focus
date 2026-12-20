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

const { GoalNotFoundError, HabitNotFoundError } = await import(
	"@focus/core/habits"
);
const { habitsRouter } = await import("../habits");
const app = new Hono().route("/api/habits", habitsRouter);

const HABIT_ID = "11111111-1111-4111-8111-111111111111";
const GOAL_ID = "22222222-2222-4222-8222-222222222222";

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
		])("%s returns 401 when not authenticated", async (method, body, path) => {
			h.state.auth = null;
			const res = await send(method, body, path);
			expect(res.status).toBe(401);
			for (const fn of Object.values(h.habits))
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
});

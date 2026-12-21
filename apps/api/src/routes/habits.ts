import { checkIn, readHabitStreaks, undoCheckIn } from "@focus/core/check-ins";
import {
	createHabit,
	deleteHabit,
	GoalNotFoundError,
	HabitNotFoundError,
	readHabits,
	updateHabit,
} from "@focus/core/habits";
import {
	checkInInputSchema,
	createHabitInputSchema,
	streaksQuerySchema,
	updateHabitInputSchema,
} from "@focus/core/types/habit";
import { Hono } from "hono";
import { type AppEnv, requireAuth } from "../auth-context";

export const habitsRouter = new Hono<AppEnv>();

habitsRouter.use("*", requireAuth);

async function readJson(c: { req: { json: () => Promise<unknown> } }) {
	try {
		return await c.req.json();
	} catch {
		return undefined;
	}
}

habitsRouter.get("/", async (c) => {
	try {
		const { user } = c.get("auth");
		const habits = await readHabits(user.id);
		return c.json({ habits });
	} catch (error) {
		console.error("[HABITS_GET]", error);
		return c.json({ error: "Internal Server Error" }, 500);
	}
});

habitsRouter.post("/", async (c) => {
	try {
		const { user, actorType, tokenName } = c.get("auth");
		const result = createHabitInputSchema.safeParse(await readJson(c));
		if (!result.success) {
			return c.json(
				{ error: "Invalid habit data", details: result.error.format() },
				400,
			);
		}

		const habit = await createHabit(result.data, user.id, actorType, tokenName);
		return c.json({ habit }, 201);
	} catch (error) {
		if (error instanceof GoalNotFoundError) {
			return c.json({ error: "Goal not found" }, 400);
		}
		console.error("[HABITS_POST]", error);
		return c.json({ error: "Internal Server Error" }, 500);
	}
});

habitsRouter.put("/", async (c) => {
	try {
		const { user, actorType, tokenName } = c.get("auth");
		const body = await readJson(c);
		const { id, ...data } = (body ?? {}) as Record<string, unknown>;

		if (typeof id !== "string" || !id) {
			return c.json({ error: "Habit ID is required" }, 400);
		}

		const result = updateHabitInputSchema.safeParse(data);
		if (!result.success) {
			return c.json(
				{ error: "Invalid habit data", details: result.error.format() },
				400,
			);
		}

		const habit = await updateHabit(
			id,
			result.data,
			user.id,
			actorType,
			tokenName,
		);
		return c.json({ habit });
	} catch (error) {
		if (error instanceof HabitNotFoundError) {
			return c.json({ error: "Habit not found" }, 404);
		}
		if (error instanceof GoalNotFoundError) {
			return c.json({ error: "Goal not found" }, 400);
		}
		console.error("[HABITS_PUT]", error);
		return c.json({ error: "Internal Server Error" }, 500);
	}
});

habitsRouter.delete("/", async (c) => {
	try {
		const { user, actorType, tokenName } = c.get("auth");
		const id = c.req.query("id");

		if (!id) {
			return c.json({ error: "Habit ID is required" }, 400);
		}

		await deleteHabit(id, user.id, actorType, tokenName);
		return c.json({ success: true });
	} catch (error) {
		if (error instanceof HabitNotFoundError) {
			return c.json({ error: "Habit not found" }, 404);
		}
		console.error("[HABITS_DELETE]", error);
		return c.json({ error: "Internal Server Error" }, 500);
	}
});

// Streaks and Check-ins take the user's local date from the client. The server
// never uses its own clock or timezone for it (ADR 0006).
habitsRouter.get("/streaks", async (c) => {
	try {
		const { user } = c.get("auth");
		const result = streaksQuerySchema.safeParse({
			today: c.req.query("today"),
		});
		if (!result.success) {
			return c.json({ error: "today must be a local date (YYYY-MM-DD)" }, 400);
		}
		const streaks = await readHabitStreaks(user.id, result.data.today);
		return c.json({ streaks });
	} catch (error) {
		console.error("[HABIT_STREAKS_GET]", error);
		return c.json({ error: "Internal Server Error" }, 500);
	}
});

habitsRouter.post("/check-ins", async (c) => {
	try {
		const { user, actorType, tokenName } = c.get("auth");
		const result = checkInInputSchema.safeParse(await readJson(c));
		if (!result.success) {
			return c.json(
				{ error: "Invalid check-in data", details: result.error.format() },
				400,
			);
		}
		const { created } = await checkIn(
			result.data.habitId,
			result.data.date,
			user.id,
			actorType,
			tokenName,
		);
		return c.json({ created }, created ? 201 : 200);
	} catch (error) {
		if (error instanceof HabitNotFoundError) {
			return c.json({ error: "Habit not found" }, 404);
		}
		console.error("[HABIT_CHECK_INS_POST]", error);
		return c.json({ error: "Internal Server Error" }, 500);
	}
});

habitsRouter.delete("/check-ins", async (c) => {
	try {
		const { user, actorType, tokenName } = c.get("auth");
		const result = checkInInputSchema.safeParse({
			habitId: c.req.query("habitId"),
			date: c.req.query("date"),
		});
		if (!result.success) {
			return c.json(
				{ error: "Invalid check-in data", details: result.error.format() },
				400,
			);
		}
		const { removed } = await undoCheckIn(
			result.data.habitId,
			result.data.date,
			user.id,
			actorType,
			tokenName,
		);
		return c.json({ removed });
	} catch (error) {
		if (error instanceof HabitNotFoundError) {
			return c.json({ error: "Habit not found" }, 404);
		}
		console.error("[HABIT_CHECK_INS_DELETE]", error);
		return c.json({ error: "Internal Server Error" }, 500);
	}
});

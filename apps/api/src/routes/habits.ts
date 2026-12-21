import {
	checkIn,
	FutureCheckInDateError,
	readCheckIns,
	readHabitStreaks,
	undoCheckIn,
} from "@focus/core/check-ins";
import {
	createHabit,
	deleteHabit,
	GoalNotFoundError,
	HabitNotFoundError,
	HabitOrderMismatchError,
	readHabits,
	reorderHabits,
	updateHabit,
} from "@focus/core/habits";
import { MAX_CHECK_IN_RANGE_DAYS } from "@focus/core/local-dates";
import {
	checkInInputSchema,
	checkInRangeQuerySchema,
	createHabitInputSchema,
	reorderHabitsInputSchema,
	streaksQuerySchema,
	updateHabitInputSchema,
} from "@focus/core/types/habit";
import { Hono } from "hono";
import { type AppEnv, requireAuth } from "../auth-context";

export const habitsRouter = new Hono<AppEnv>();

const FUTURE_DATE_MESSAGE = "date must not be after today";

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

// The user's whole Habit order, first to last. Scoped to the signed-in user:
// the body never names one.
habitsRouter.put("/order", async (c) => {
	try {
		const { user } = c.get("auth");
		const result = reorderHabitsInputSchema.safeParse(await readJson(c));
		if (!result.success) {
			return c.json(
				{ error: "Invalid habit order", details: result.error.format() },
				400,
			);
		}
		const habits = await reorderHabits(result.data.ids, user.id);
		return c.json({ habits });
	} catch (error) {
		if (error instanceof HabitOrderMismatchError) {
			return c.json({ error: "Habit order is out of date" }, 409);
		}
		console.error("[HABITS_ORDER_PUT]", error);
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

// The Check-ins in a bounded range of local dates, for the calendar. Scoped
// to the signed-in user.
habitsRouter.get("/check-ins", async (c) => {
	try {
		const { user } = c.get("auth");
		const result = checkInRangeQuerySchema.safeParse({
			from: c.req.query("from"),
			to: c.req.query("to"),
		});
		if (!result.success) {
			return c.json(
				{
					error: `from and to must be local dates (YYYY-MM-DD), at most ${MAX_CHECK_IN_RANGE_DAYS} days apart`,
				},
				400,
			);
		}
		const checkIns = await readCheckIns(user.id, result.data);
		return c.json({ checkIns });
	} catch (error) {
		console.error("[HABIT_CHECK_INS_GET]", error);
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
			{ date: result.data.date, today: result.data.today },
			user.id,
			actorType,
			tokenName,
		);
		return c.json({ created }, created ? 201 : 200);
	} catch (error) {
		if (error instanceof FutureCheckInDateError) {
			return c.json({ error: FUTURE_DATE_MESSAGE }, 400);
		}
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
			today: c.req.query("today"),
		});
		if (!result.success) {
			return c.json(
				{ error: "Invalid check-in data", details: result.error.format() },
				400,
			);
		}
		const { removed } = await undoCheckIn(
			result.data.habitId,
			{ date: result.data.date, today: result.data.today },
			user.id,
			actorType,
			tokenName,
		);
		return c.json({ removed });
	} catch (error) {
		if (error instanceof FutureCheckInDateError) {
			return c.json({ error: FUTURE_DATE_MESSAGE }, 400);
		}
		if (error instanceof HabitNotFoundError) {
			return c.json({ error: "Habit not found" }, 404);
		}
		console.error("[HABIT_CHECK_INS_DELETE]", error);
		return c.json({ error: "Internal Server Error" }, 500);
	}
});

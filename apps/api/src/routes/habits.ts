import {
	createHabit,
	deleteHabit,
	GoalNotFoundError,
	HabitNotFoundError,
	readHabits,
	updateHabit,
} from "@focus/core/habits";
import {
	createHabitInputSchema,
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

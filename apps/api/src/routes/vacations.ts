import { readVacations } from "@focus/core/vacations";
import { Hono } from "hono";
import { type AppEnv, requireAuth } from "../auth-context";

export const vacationsRouter = new Hono<AppEnv>();

vacationsRouter.use("*", requireAuth);

// The web only reads Vacations. They are created, edited and deleted through
// MCP alone (ADR 0009), so no other method is registered here.
vacationsRouter.get("/", async (c) => {
	try {
		const { user } = c.get("auth");
		const vacations = await readVacations(user.id);
		return c.json({ vacations });
	} catch (error) {
		console.error("[VACATIONS_GET]", error);
		return c.json({ error: "Internal Server Error" }, 500);
	}
});

import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createRecordingDb } from "../../../../../packages/core/src/lib/__tests__/helpers/recording-db";

// Runs the route on the real storage functions, with only the database faked.
const h = vi.hoisted(() => ({ db: undefined as unknown }));

vi.mock("../../auth-context", () => ({
	requireAuth: async (c: any, next: any) => {
		c.set("auth", { user: { id: "user-1" }, actorType: "user" });
		await next();
	},
}));

vi.mock("@focus/core/db", () => ({ getDb: () => h.db }));

const { goalsRouter } = await import("../goals");
const app = new Hono().route("/api/goals", goalsRouter);

const GOAL_ID = "44444444-4444-4444-8444-444444444444";

const update = () =>
	app.request("/api/goals", {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ id: GOAL_ID, name: "Japan" }),
	});
const remove = () =>
	app.request(`/api/goals?id=${GOAL_ID}`, { method: "DELETE" });

describe.each([
	["PUT /api/goals", update],
	["DELETE /api/goals", remove],
])("%s", (_name, send) => {
	it("changes the user's own goal", async () => {
		h.db = createRecordingDb([[{ name: "Japan" }]]).db;
		const res = await send();
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ success: true });
	});

	it("answers 404 for a goal that is not found", async () => {
		h.db = createRecordingDb([[]]).db;
		const res = await send();
		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({ error: "Goal not found" });
	});
});

import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createRecordingDb } from "../../../../../packages/core/src/lib/__tests__/helpers/recording-db";

// Runs the routes on the real storage functions, with only the database faked.
const h = vi.hoisted(() => ({ db: undefined as unknown }));

vi.mock("../../auth-context", () => ({
	requireAuth: async (c: any, next: any) => {
		c.set("auth", { user: { id: "user-1" }, actorType: "user" });
		await next();
	},
}));

vi.mock("@focus/core/db", () => ({ getDb: () => h.db }));

const { milestonesRouter } = await import("../milestones");
const { projectsRouter } = await import("../projects");
const app = new Hono()
	.route("/api/milestones", milestonesRouter)
	.route("/api/projects", projectsRouter);

const ID = "11111111-1111-4111-8111-111111111111";
const GOAL_ID = "44444444-4444-4444-8444-444444444444";

const put = (path: string, body: object) =>
	app.request(path, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ id: ID, ...body }),
	});
const remove = (path: string) =>
	app.request(`${path}?id=${ID}`, { method: "DELETE" });

const requests = [
	[
		"PUT /api/projects",
		() => put("/api/projects", { name: "Renamed" }),
		"Project not found",
	],
	[
		"PUT /api/projects with a Goal that is not found either",
		() => put("/api/projects", { goalId: GOAL_ID }),
		"Project not found",
	],
	["DELETE /api/projects", () => remove("/api/projects"), "Project not found"],
	[
		"PUT /api/milestones",
		() => put("/api/milestones", { title: "Renamed" }),
		"Milestone not found",
	],
	[
		"DELETE /api/milestones",
		() => remove("/api/milestones"),
		"Milestone not found",
	],
] as const;

describe("an item that is missing or belongs to another user", () => {
	it.each(
		requests,
	)("gets 404 and no activity entry from %s", async (_name, send, error) => {
		const { db, queries } = createRecordingDb([]);
		h.db = db;

		const res = await send();

		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({ error });
		expect(queries.filter((q) => q.table === "actions")).toEqual([]);
	});
});

describe("the user's own item", () => {
	it.each([
		["PUT /api/projects", () => put("/api/projects", { name: "Renamed" })],
		["DELETE /api/projects", () => remove("/api/projects")],
		["PUT /api/milestones", () => put("/api/milestones", { title: "Renamed" })],
		["DELETE /api/milestones", () => remove("/api/milestones")],
	])("is still changed and logged by %s", async (_name, send) => {
		const own = { id: ID, name: "Mine" };
		const { db, queries } = createRecordingDb([[own], [own]]);
		h.db = db;

		const res = await send();

		expect(res.status).toBe(200);
		expect(queries.at(-1)).toMatchObject({ op: "insert", table: "actions" });
	});
});

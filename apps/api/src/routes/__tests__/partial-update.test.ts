import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createRecordingDb } from "../../../../../packages/core/src/lib/__tests__/helpers/recording-db";

// Runs the routes on the real storage functions, with only the database faked,
// so these tests see the columns an update writes.
const h = vi.hoisted(() => ({ db: undefined as unknown }));

vi.mock("../../auth-context", () => ({
	requireAuth: async (c: any, next: any) => {
		c.set("auth", { user: { id: "user-1" }, actorType: "user" });
		await next();
	},
}));

vi.mock("@focus/core/db", () => ({ getDb: () => h.db }));

const { tasksRouter } = await import("../tasks");
const { projectsRouter } = await import("../projects");
const app = new Hono()
	.route("/api/tasks", tasksRouter)
	.route("/api/projects", projectsRouter);

const ID = "11111111-1111-4111-8111-111111111111";

/** Sends an update and returns the columns it wrote, apart from the time. */
async function writtenBy(method: string, path: string, body: unknown) {
	const row = { title: "Write the report", name: "Reports", status: "todo" };
	const { db, queries } = createRecordingDb([[row], [row]]);
	h.db = db;
	const res = await app.request(path, {
		method,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	expect(res.status).toBe(200);
	const update = queries.find((q) => q.op === "update");
	const { updated_at: _time, ...columns } = (update?.values ?? {}) as Record<
		string,
		unknown
	>;
	return columns;
}

describe("a partial task update", () => {
	it.each([
		["PATCH", `/api/tasks/${ID}`, {}],
		["PUT", "/api/tasks", { id: ID }],
	])("writes only the fields %s was sent", async (method, path, body) => {
		expect(
			await writtenBy(method, path, { ...body, title: "Renamed" }),
		).toEqual({ title: "Renamed" });
	});

	it.each([
		["PATCH", `/api/tasks/${ID}`, {}],
		["PUT", "/api/tasks", { id: ID }],
	])("still sets the order and clears the dates when %s sends them", async (method, path, body) => {
		expect(
			await writtenBy(method, path, {
				...body,
				orderNum: 3,
				dueDate: "2026-12-31T00:00:00.000Z",
				planDate: null,
				completedAt: null,
			}),
		).toEqual({
			order_num: 3,
			due_date: new Date("2026-12-31T00:00:00.000Z"),
			plan_date: null,
			completed_at: null,
		});
	});
});

describe("a partial project update", () => {
	it("writes only the fields PUT was sent", async () => {
		expect(
			await writtenBy("PUT", "/api/projects", { id: ID, isFavorite: true }),
		).toEqual({ isFavorite: true });
	});

	it("still changes the kind, priority, status and view when PUT sends them", async () => {
		expect(
			await writtenBy("PUT", "/api/projects", {
				id: ID,
				kind: "group",
				priority: "p1",
				status: "frozen",
				viewType: "roadmap",
			}),
		).toEqual({
			kind: "group",
			priority: "p1",
			status: "frozen",
			view_type: "roadmap",
		});
	});
});

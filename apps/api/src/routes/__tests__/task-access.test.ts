import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRecordingDb } from "../../../../../packages/core/src/lib/__tests__/helpers/recording-db";

// Runs the routes on the real storage functions, with only the database faked,
// so these tests see every query a request makes.
const h = vi.hoisted(() => ({
	db: undefined as unknown,
	auth: undefined as unknown,
}));

vi.mock("../../auth-context", () => ({
	requireAuth: async (c: any, next: any) => {
		c.set("auth", h.auth);
		await next();
	},
}));

vi.mock("@focus/core/db", () => ({ getDb: () => h.db }));

const { tasksRouter } = await import("../tasks");
const { projectsRouter } = await import("../projects");
const app = new Hono()
	.route("/api/tasks", tasksRouter)
	.route("/api/projects", projectsRouter);

const TASK_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const storedTask = { id: TASK_ID, title: "Write the report", status: "todo" };

const send = (method: string, path: string, body?: unknown) =>
	app.request(path, {
		method,
		headers: { "Content-Type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});

function useDb(results: unknown[]) {
	const recording = createRecordingDb(results);
	h.db = recording.db;
	return recording.queries;
}

beforeEach(() => {
	h.auth = { user: { id: "user-1" }, actorType: "user" };
});

describe("a task the caller cannot reach", () => {
	it.each([
		["GET", `/api/tasks/${TASK_ID}`, undefined],
		["PATCH", `/api/tasks/${TASK_ID}`, { title: "Renamed" }],
		["PUT", "/api/tasks", { id: TASK_ID, title: "Renamed" }],
		["DELETE", `/api/tasks/${TASK_ID}`, undefined],
	])("answers 404 to %s and logs no activity", async (method, path, body) => {
		const queries = useDb([]);

		const res = await send(method, path, body);

		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({ error: "Task not found" });
		expect(queries.length).toBeGreaterThan(0);
		for (const query of queries) {
			expect(query).toMatchObject({
				table: "tasks",
				params: [TASK_ID, "user-1"],
			});
		}
	});
});

describe("a reference to something that is not the caller's", () => {
	const newTask = { title: "Report", priority: "p2", projectId: null };
	const newProject = { name: "Reports", color: "#10b981", isFavorite: false };

	it.each([
		[
			"Project",
			"POST",
			"/api/tasks",
			{ ...newTask, projectId: OTHER_ID },
			[[]],
		],
		[
			"Parent task",
			"POST",
			"/api/tasks",
			{ ...newTask, parentId: OTHER_ID },
			[[]],
		],
		[
			"Project",
			"PATCH",
			`/api/tasks/${TASK_ID}`,
			{ projectId: OTHER_ID },
			[[storedTask], []],
		],
		[
			"Parent task",
			"PUT",
			"/api/tasks",
			{ id: TASK_ID, parentId: OTHER_ID },
			[[storedTask], []],
		],
		[
			"Goal",
			"POST",
			"/api/projects",
			{ ...newProject, goalId: OTHER_ID },
			[[]],
		],
		[
			"Parent project",
			"PUT",
			"/api/projects",
			{ id: TASK_ID, parentProjectId: OTHER_ID },
			[[{ goalId: null, parentProjectId: null }], []],
		],
	])("answers 400 '%s not found' to %s %s and writes nothing", async (reference, method, path, body, results) => {
		const queries = useDb(results);

		const res = await send(method, path, body);

		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({ error: `${reference} not found` });
		expect(queries.filter((q) => q.op !== "select")).toEqual([]);
	});
});

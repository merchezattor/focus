import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRecordingDb } from "../../../../../packages/core/src/lib/__tests__/helpers/recording-db";

// Runs the route on the real storage functions, with only the database faked,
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
const app = new Hono().route("/api/tasks", tasksRouter);

const OWNER = "user-owner";
const TASK_ID = "11111111-1111-4111-8111-111111111111";
const COMMENT_ID = "22222222-2222-4222-8222-222222222222";
const ownedTask = { id: TASK_ID, title: "Write the report", status: "todo" };

const patch = (body: unknown) =>
	app.request(`/api/tasks/${TASK_ID}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});

const comments = [
	{
		id: COMMENT_ID,
		content: "A comment",
		postedAt: "2026-12-01T10:00:00.000Z",
	},
];

function useDb(results: unknown[]) {
	const recording = createRecordingDb(results);
	h.db = recording.db;
	return recording.queries;
}

describe("PATCH /api/tasks/:id with comments", () => {
	beforeEach(() => {
		h.auth = { user: { id: OWNER }, actorType: "user" };
	});

	it.each([
		["comments to add", { comments }],
		["an empty comment list", { comments: [] }],
		["comments and a new title", { title: "Renamed", comments }],
	])("answers 404 and writes nothing for a task the caller cannot reach, given %s", async (_name, body) => {
		h.auth = { user: { id: "user-other" }, actorType: "user" };
		// Another user's task and a missing one both come back as no row.
		const queries = useDb([]);

		const res = await patch(body);

		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({ error: "Task not found" });
		expect(queries.length).toBeGreaterThan(0);
		for (const query of queries) {
			expect(query).toMatchObject({
				op: "select",
				table: "tasks",
				where: '("tasks"."id" = $1 and "tasks"."user_id" = $2)',
				params: [TASK_ID, "user-other"],
			});
		}
	});

	it.each([
		["user", undefined],
		["agent", "hermes"],
	])("adds a comment to the owner's task for actor type %s", async (actorType, tokenName) => {
		h.auth = { user: { id: OWNER }, actorType, tokenName };
		// Comments alone change no field of the task, so updateTask only reads it.
		// syncComments then reads the task and its comments, of which there are
		// none yet.
		const queries = useDb([[ownedTask], [ownedTask], []]);

		const res = await patch({ comments });

		expect(res.status).toBe(200);
		expect(queries.filter((q) => q.table === "comments")).toMatchObject([
			{ op: "select", params: [TASK_ID] },
			{
				op: "insert",
				values: {
					id: COMMENT_ID,
					task_id: TASK_ID,
					userId: OWNER,
					actorType,
				},
			},
		]);
		expect(queries.filter((q) => q.table === "tasks")).toMatchObject([
			{ op: "select" },
			{ op: "select" },
		]);
		expect(queries.at(-1)).toMatchObject({
			op: "insert",
			table: "actions",
			values: {
				entityId: TASK_ID,
				userId: OWNER,
				actorType,
				changes: { comments: "added" },
			},
		});
	});
});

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
		// addNewComments then reads the task and its comments, of which there are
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

describe("PATCH /api/tasks/:id with a list that leaves comments out", () => {
	it.each([
		["an empty list", []],
		["only the new comment", comments],
	])("removes no comment, given %s", async (_name, sent) => {
		h.auth = { user: { id: OWNER }, actorType: "user" };
		const stored = [{ id: "33333333-3333-4333-8333-333333333333" }];
		const queries = useDb([[ownedTask], [ownedTask], stored]);

		const res = await patch({ comments: sent });

		expect(res.status).toBe(200);
		expect(queries.filter((q) => q.op === "delete")).toEqual([]);
	});
});

describe("DELETE /api/tasks/:id/comments/:commentId", () => {
	const remove = () =>
		app.request(`/api/tasks/${TASK_ID}/comments/${COMMENT_ID}`, {
			method: "DELETE",
		});

	it.each([
		["user", undefined],
		["agent", "hermes"],
	])("removes a comment from the owner's task for actor type %s", async (actorType, tokenName) => {
		h.auth = { user: { id: OWNER }, actorType, tokenName };
		const queries = useDb([[ownedTask], [{ id: COMMENT_ID }]]);

		const res = await remove();

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ success: true });
		expect(queries.filter((q) => q.op !== "select")).toMatchObject([
			{ op: "delete", table: "comments", params: [COMMENT_ID, TASK_ID] },
		]);
	});

	it("answers 404 and writes nothing for a task the caller cannot reach", async () => {
		h.auth = { user: { id: "user-other" }, actorType: "user" };
		const queries = useDb([]);

		const res = await remove();

		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({ error: "Task not found" });
		expect(queries).toMatchObject([
			{ op: "select", table: "tasks", params: [TASK_ID, "user-other"] },
		]);
	});

	it("answers 404 when the task has no such comment", async () => {
		h.auth = { user: { id: OWNER }, actorType: "user" };
		useDb([[ownedTask], []]);

		const res = await remove();

		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({ error: "Comment not found" });
	});
});

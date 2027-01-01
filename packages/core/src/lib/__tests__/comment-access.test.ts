import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRecordingDb } from "./helpers/recording-db";

const h = vi.hoisted(() => ({ db: undefined as unknown }));

vi.mock("../../db", () => ({ getDb: () => h.db }));

import { taskTools } from "../mcp/tools/tasks";
import {
	addNewComments,
	CommentNotFoundError,
	deleteComment,
	TaskNotFoundError,
} from "../storage";

const OWNER = "user-owner";
const TASK_ID = "11111111-1111-4111-8111-111111111111";
const KEPT_ID = "22222222-2222-4222-8222-222222222222";
const UNSENT_ID = "33333333-3333-4333-8333-333333333333";
const ADDED_ID = "44444444-4444-4444-8444-444444444444";

const ownedTask = { id: TASK_ID, title: "Write the report", userId: OWNER };
const comment = (id: string) => ({
	id,
	content: "A comment",
	postedAt: new Date("2026-12-01T10:00:00Z"),
});

/** Queues the results of the next queries, in order, and records the queries. */
function useDb(results: unknown[]) {
	const recording = createRecordingDb(results);
	h.db = recording.db;
	return recording.queries;
}

const writes = (queries: ReturnType<typeof useDb>) =>
	queries.filter((q) => q.op !== "select");

beforeEach(() => {
	h.db = undefined;
});

describe("addNewComments", () => {
	it("refuses a task that is not the actor's, or that does not exist, before any write", async () => {
		// The lookup is scoped to the actor, so both cases find no row.
		const queries = useDb([[]]);

		await expect(
			addNewComments(TASK_ID, [comment(ADDED_ID)], "user-other"),
		).rejects.toBeInstanceOf(TaskNotFoundError);

		expect(queries).toHaveLength(1);
		expect(queries[0]).toMatchObject({
			op: "select",
			table: "tasks",
			where: '("tasks"."id" = $1 and "tasks"."user_id" = $2)',
			params: [TASK_ID, "user-other"],
		});
	});

	it("refuses an empty comment list on a task the actor cannot reach", async () => {
		const queries = useDb([[]]);

		await expect(
			addNewComments(TASK_ID, [], "user-other"),
		).rejects.toBeInstanceOf(TaskNotFoundError);

		expect(writes(queries)).toEqual([]);
	});

	it.each([
		["user", undefined],
		["agent", "hermes"],
	] as const)("adds the new comments and removes none for actor type %s", async (actorType, tokenName) => {
		const queries = useDb([[ownedTask], [{ id: KEPT_ID }, { id: UNSENT_ID }]]);

		await addNewComments(
			TASK_ID,
			[comment(KEPT_ID), comment(ADDED_ID)],
			OWNER,
			actorType,
			tokenName,
		);

		expect(writes(queries)).toMatchObject([
			{
				op: "insert",
				table: "comments",
				values: { id: ADDED_ID, task_id: TASK_ID, userId: OWNER, actorType },
			},
			{
				op: "insert",
				table: "actions",
				values: {
					entityId: TASK_ID,
					actorType,
					metadata: {
						commentId: ADDED_ID,
						title: "Write the report",
						tokenName,
					},
				},
			},
		]);
	});
});

describe("deleteComment", () => {
	it("removes a comment from the owner's task, whoever wrote it", async () => {
		const queries = useDb([[ownedTask], [{ id: KEPT_ID }]]);

		await deleteComment(TASK_ID, KEPT_ID, OWNER);

		expect(queries[0]).toMatchObject({
			op: "select",
			table: "tasks",
			params: [TASK_ID, OWNER],
		});
		// No condition on the author: task_id alone keeps it to this task.
		expect(writes(queries)).toMatchObject([
			{
				op: "delete",
				table: "comments",
				where: '("comments"."id" = $1 and "comments"."task_id" = $2)',
				params: [KEPT_ID, TASK_ID],
			},
		]);
	});

	it("refuses a task the actor cannot reach before any write, even for the comment's author", async () => {
		const queries = useDb([[]]);

		await expect(
			deleteComment(TASK_ID, KEPT_ID, "user-author"),
		).rejects.toBeInstanceOf(TaskNotFoundError);

		expect(writes(queries)).toEqual([]);
	});

	it("says so when the task has no such comment", async () => {
		useDb([[ownedTask], []]);

		await expect(deleteComment(TASK_ID, KEPT_ID, OWNER)).rejects.toBeInstanceOf(
			CommentNotFoundError,
		);
	});
});

describe("focus_add_task_comment", () => {
	const addComment = (userId: string) => {
		const tool = taskTools.find((t) => t.name === "focus_add_task_comment");
		if (!tool) throw new Error("no tool focus_add_task_comment");
		return tool.handler({ taskId: TASK_ID, content: "A comment" }, {
			user: { id: userId },
			actorType: "agent",
			tokenName: "hermes",
		} as never);
	};

	it("answers like focus_get_task for a task the caller cannot reach, and writes nothing", async () => {
		const queries = useDb([[]]);

		const res = await addComment("user-other");

		expect(res.isError).toBe(true);
		expect(JSON.parse(res.content[0].text)).toEqual({
			success: false,
			error: "Task not found or access denied",
		});
		expect(queries).toHaveLength(1);
		expect(queries[0]).toMatchObject({
			op: "select",
			table: "tasks",
			params: [TASK_ID, "user-other"],
		});
	});

	it("adds the comment and logs it for the owner's agent", async () => {
		const queries = useDb([[ownedTask], []]);

		const res = await addComment(OWNER);

		expect(res.isError).toBeUndefined();
		expect(JSON.parse(res.content[0].text)).toMatchObject({
			success: true,
			data: { content: "A comment" },
		});
		expect(writes(queries)).toMatchObject([
			{
				op: "insert",
				table: "comments",
				values: { task_id: TASK_ID, userId: OWNER, actorType: "agent" },
			},
			{
				op: "insert",
				table: "actions",
				values: {
					entityId: TASK_ID,
					metadata: { title: "Write the report", tokenName: "hermes" },
				},
			},
		]);
	});
});

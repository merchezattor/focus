import { describe, expect, it, vi } from "vitest";
import { createRecordingDb } from "./helpers/recording-db";

const h = vi.hoisted(() => ({ db: undefined as unknown }));

vi.mock("../../db", () => ({ getDb: () => h.db }));

import { taskTools } from "../mcp/tools/tasks";
import { deleteTask, TaskNotFoundError, updateTask } from "../storage";

const TASK_ID = "11111111-1111-4111-8111-111111111111";

/** Queues the results of the next queries, in order, and records the queries. */
function useDb(results: unknown[]) {
	const recording = createRecordingDb(results);
	h.db = recording.db;
	return recording.queries;
}

function callTool(name: string, args: unknown, userId = "user-1") {
	const tool = taskTools.find((t) => t.name === name);
	if (!tool) throw new Error(`no tool ${name}`);
	return tool.handler(
		args as never,
		{
			user: { id: userId },
			actorType: "agent",
			tokenName: "hermes",
		} as never,
	);
}

describe("a task the actor cannot reach", () => {
	// Another user's task and a missing one both come back as no row.
	it.each([
		["a changed field", { title: "Renamed" }],
		["no fields", {}],
	])("is refused by updateTask before any write, given %s", async (_name, updates) => {
		const queries = useDb([]);

		await expect(updateTask(TASK_ID, updates, "user-1")).rejects.toBeInstanceOf(
			TaskNotFoundError,
		);

		expect(queries).toMatchObject([
			{ op: "select", table: "tasks", params: [TASK_ID, "user-1"] },
		]);
	});

	it("is refused by deleteTask without an activity entry", async () => {
		const queries = useDb([]);

		await expect(deleteTask(TASK_ID, "user-1")).rejects.toBeInstanceOf(
			TaskNotFoundError,
		);

		expect(queries.filter((q) => q.table !== "tasks")).toEqual([]);
		for (const query of queries) {
			expect(query.params).toEqual([TASK_ID, "user-1"]);
		}
	});

	it.each([
		["focus_update_task", { id: TASK_ID, title: "Renamed" }],
		["focus_delete_task", { id: TASK_ID }],
	])("gets the focus_get_task answer from %s", async (name, args) => {
		useDb([]);
		const expected = await callTool("focus_get_task", { id: TASK_ID });

		const queries = useDb([]);
		const res = await callTool(name, args);

		expect(res).toEqual(expected);
		expect(res.isError).toBe(true);
		expect(queries.filter((q) => q.table === "actions")).toEqual([]);
	});
});

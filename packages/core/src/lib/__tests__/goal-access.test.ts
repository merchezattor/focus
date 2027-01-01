import { describe, expect, it, vi } from "vitest";
import { createRecordingDb } from "./helpers/recording-db";

const h = vi.hoisted(() => ({ db: undefined as unknown }));

vi.mock("../../db", () => ({ getDb: () => h.db }));

import { GoalNotFoundError } from "../habits";
import { goalTools } from "../mcp/tools/goals";
import { deleteGoal, updateGoal } from "../storage";

const GOAL_ID = "44444444-4444-4444-8444-444444444444";

/** Queues the results of the next queries, in order, and records the queries. */
function useDb(results: unknown[]) {
	const recording = createRecordingDb(results);
	h.db = recording.db;
	return recording.queries;
}

describe("a goal", () => {
	const ownGoalOnly = {
		table: "goals",
		where: '("goals"."id" = $1 and "goals"."user_id" = $2)',
		params: [GOAL_ID, "user-1"],
	};

	it.each([
		["update", () => updateGoal(GOAL_ID, { name: "Japan" }, "user-1")],
		["delete", () => deleteGoal(GOAL_ID, "user-1")],
	])("accepts one %s from its own user only", async (op, change) => {
		const queries = useDb([[{ name: "Japan" }]]);
		await change();
		expect(queries).toMatchObject([
			{ op, ...ownGoalOnly },
			{ op: "insert", table: "actions" },
		]);
	});

	it.each([
		["update", () => updateGoal(GOAL_ID, { name: "Japan" }, "user-1")],
		["delete", () => deleteGoal(GOAL_ID, "user-1")],
	])("that is not found gives an error and no activity entry on %s", async (_op, change) => {
		const queries = useDb([[]]);
		await expect(change()).rejects.toBeInstanceOf(GoalNotFoundError);
		expect(queries.filter((q) => q.table === "actions")).toEqual([]);
	});

	it.each([
		["focus_update_goal", { id: GOAL_ID, name: "Japan" }, "updating"],
		["focus_delete_goal", { id: GOAL_ID }, "deleting"],
	])("that is not found makes %s fail", async (name, args, verb) => {
		useDb([[]]);
		const tool = goalTools.find((t) => t.name === name);
		if (!tool) throw new Error(`no tool ${name}`);

		const res = await tool.handler(
			args as never,
			{ user: { id: "user-1" }, actorType: "agent" } as never,
		);

		expect(res).toEqual({
			content: [{ type: "text", text: `Error ${verb} goal: Goal not found` }],
			isError: true,
		});
	});
});

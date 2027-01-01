import { describe, expect, it, vi } from "vitest";
import { createRecordingDb } from "./helpers/recording-db";

const h = vi.hoisted(() => ({ db: undefined as unknown }));

vi.mock("../../db", () => ({ getDb: () => h.db }));

import { GoalNotFoundError } from "../habits";
import { goalTools } from "../mcp/tools/goals";
import { milestoneTools } from "../mcp/tools/milestones";
import { projectTools } from "../mcp/tools/projects";
import { MilestoneNotFoundError } from "../milestone-links";
import {
	deleteMilestone,
	deleteProject,
	ProjectNotFoundError,
	updateGoal,
	updateMilestone,
	updateProject,
} from "../storage";

const ID = "11111111-1111-4111-8111-111111111111";
const GOAL_ID = "44444444-4444-4444-8444-444444444444";

/** Every lookup finds no row: a missing item and another user's look the same. */
function useEmptyDb() {
	const recording = createRecordingDb([]);
	h.db = recording.db;
	return recording.queries;
}

describe("an item that is missing or belongs to another user", () => {
	it.each([
		[
			"updateProject with a changed field",
			() => updateProject(ID, { name: "Renamed" }, "user-1"),
			ProjectNotFoundError,
		],
		[
			"updateProject with a Parent that is not found either",
			() => updateProject(ID, { goalId: GOAL_ID }, "user-1"),
			ProjectNotFoundError,
		],
		[
			"updateProject with no fields",
			() => updateProject(ID, {}, "user-1"),
			ProjectNotFoundError,
		],
		["deleteProject", () => deleteProject(ID, "user-1"), ProjectNotFoundError],
		[
			"updateMilestone with a changed field",
			() => updateMilestone(ID, { title: "Renamed" }, "user-1"),
			MilestoneNotFoundError,
		],
		[
			"updateMilestone with no fields",
			() => updateMilestone(ID, {}, "user-1"),
			MilestoneNotFoundError,
		],
		[
			"deleteMilestone",
			() => deleteMilestone(ID, "user-1"),
			MilestoneNotFoundError,
		],
		[
			"updateGoal with no fields",
			() => updateGoal(ID, {}, "user-1"),
			GoalNotFoundError,
		],
	])("is refused by %s, and no activity entry is logged", async (_name, change, error) => {
		const queries = useEmptyDb();

		await expect(change()).rejects.toBeInstanceOf(error);

		expect(queries.length).toBeGreaterThan(0);
		for (const query of queries) {
			expect(query.table).not.toBe("actions");
			expect(query.params).toEqual([ID, "user-1"]);
		}
	});

	it.each([
		[
			"focus_update_project",
			{ id: ID, name: "Renamed" },
			"Error updating project: Project not found",
		],
		[
			"focus_delete_project",
			{ id: ID },
			"Error deleting project: Project not found",
		],
		[
			"focus_update_milestone",
			{ id: ID, title: "Renamed" },
			"Error updating milestone: Milestone not found",
		],
		[
			"focus_delete_milestone",
			{ id: ID },
			"Error deleting milestone: Milestone not found",
		],
		["focus_update_goal", { id: ID }, "Error updating goal: Goal not found"],
	])("makes %s answer with an error", async (name, args, text) => {
		useEmptyDb();
		const tool = [...projectTools, ...milestoneTools, ...goalTools].find(
			(t) => t.name === name,
		);
		if (!tool) throw new Error(`no tool ${name}`);

		const res = await tool.handler(
			args as never,
			{ user: { id: "user-1" }, actorType: "agent" } as never,
		);

		expect(res).toEqual({ content: [{ type: "text", text }], isError: true });
	});
});

describe("a project deleted while it is being updated", () => {
	it("is not found, and no activity entry is logged", async () => {
		const own = { goalId: null, parentProjectId: null };
		const recording = createRecordingDb([[own], []]);
		h.db = recording.db;

		await expect(
			updateProject(ID, { name: "Renamed" }, "user-1"),
		).rejects.toBeInstanceOf(ProjectNotFoundError);

		expect(recording.queries.map((q) => `${q.op} ${q.table}`)).toEqual([
			"select projects",
			"update projects",
		]);
	});
});

describe("an update with no fields for the user's own item", () => {
	it.each([
		["updateProject", () => updateProject(ID, {}, "user-1")],
		["updateMilestone", () => updateMilestone(ID, {}, "user-1")],
		["updateGoal", () => updateGoal(ID, {}, "user-1")],
	])("is accepted by %s and writes nothing", async (_name, change) => {
		const recording = createRecordingDb([[{ id: ID, name: "Mine" }]]);
		h.db = recording.db;

		await change();

		expect(recording.queries.filter((q) => q.op !== "select")).toEqual([]);
	});
});

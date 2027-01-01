import { describe, expect, it, vi } from "vitest";
import { createRecordingDb } from "./helpers/recording-db";

const h = vi.hoisted(() => ({ db: undefined as unknown }));

vi.mock("../../db", () => ({ getDb: () => h.db }));

import type { Project, Task } from "../../types";
import { projectTools } from "../mcp/tools/projects";
import { taskTools } from "../mcp/tools/tasks";
import {
	createProject,
	createTask,
	createTasksBulk,
	deleteProject,
	deleteTask,
	TaskNotFoundError,
	updateProject,
	updateTask,
} from "../storage";

const TASK_ID = "11111111-1111-4111-8111-111111111111";
const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const PARENT_ID = "33333333-3333-4333-8333-333333333333";
const GOAL_ID = "44444444-4444-4444-8444-444444444444";

const task = (over: Partial<Task> = {}): Task => ({
	id: TASK_ID,
	title: "Write the report",
	projectId: null,
	dueDate: null,
	completedAt: null,
	priority: "p2",
	status: "todo",
	orderNum: 0,
	createdAt: new Date(),
	updatedAt: new Date(),
	...over,
});

const project = (over: Partial<Project> = {}): Project => ({
	id: PROJECT_ID,
	name: "Reports",
	color: "#10b981",
	kind: "project",
	priority: "p4",
	status: "working",
	isFavorite: false,
	...over,
});

/** Queues the results of the next queries, in order, and records the queries. */
function useDb(results: unknown[]) {
	const recording = createRecordingDb(results);
	h.db = recording.db;
	return recording.queries;
}

const writes = (queries: ReturnType<typeof useDb>) =>
	queries.filter((q) => q.op !== "select");

function callTool(name: string, args: unknown, userId = "user-1") {
	const tool = [...taskTools, ...projectTools].find((t) => t.name === name);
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

describe("a task's project and parent task", () => {
	// Another user's project and a missing one both come back as no row.
	it.each([
		["project", { projectId: PROJECT_ID }, "projects", "Project not found"],
		["parent task", { parentId: PARENT_ID }, "tasks", "Parent task not found"],
	])("are refused before any write when the %s is not the user's", async (_name, reference, table, message) => {
		const lookup = {
			op: "select",
			table,
			where: `("${table}"."id" in ($1) and "${table}"."user_id" = $2)`,
			params: [Object.values(reference)[0], "user-1"],
		};

		let queries = useDb([[]]);
		await expect(createTask(task(reference), "user-1")).rejects.toThrow(
			message,
		);
		expect(queries).toMatchObject([lookup]);

		queries = useDb([[]]);
		await expect(createTasksBulk([task(reference)], "user-1")).rejects.toThrow(
			message,
		);
		expect(queries).toMatchObject([lookup]);

		queries = useDb([[{ title: "Write the report", status: "todo" }], []]);
		await expect(updateTask(TASK_ID, reference, "user-1")).rejects.toThrow(
			message,
		);
		expect(queries.slice(1)).toMatchObject([lookup]);
	});

	it("are saved when they are the user's own", async () => {
		const references = { projectId: PROJECT_ID, parentId: PARENT_ID };
		const queries = useDb([[{ id: PROJECT_ID }], [{ id: PARENT_ID }]]);

		await createTask(task(references), "user-1", "agent");

		expect(writes(queries)[0]).toMatchObject({
			op: "insert",
			table: "tasks",
			values: { project_id: PROJECT_ID, parent_id: PARENT_ID },
		});
	});

	it("can be cleared without a lookup", async () => {
		const current = { title: "Write the report", status: "todo" };
		const queries = useDb([[current], [current]]);

		await updateTask(TASK_ID, { projectId: null, parentId: null }, "user-1");

		expect(queries[1]).toMatchObject({
			op: "update",
			table: "tasks",
			values: { project_id: null, parent_id: null },
		});
	});

	it("may name a parent made in the same bulk create", async () => {
		const queries = useDb([[{ id: PROJECT_ID }]]);

		await createTasksBulk(
			[
				task({ id: PARENT_ID, projectId: PROJECT_ID }),
				task({ projectId: PROJECT_ID, parentId: PARENT_ID }),
			],
			"user-1",
		);

		expect(queries.filter((q) => q.op === "select")).toMatchObject([
			{ table: "projects", params: [PROJECT_ID, "user-1"] },
		]);
		expect(writes(queries)[0]).toMatchObject({ op: "insert", table: "tasks" });
	});

	it.each([
		[
			"focus_create_task",
			{ title: "Report", priority: "p2", projectId: PROJECT_ID },
			[[]],
		],
		[
			"focus_update_task",
			{ id: TASK_ID, projectId: PROJECT_ID },
			[[{ title: "Report", status: "todo" }], []],
		],
		[
			"focus_create_project_roadmap",
			{
				projectId: PROJECT_ID,
				sections: [{ title: "Phase 1", subtasks: [{ title: "Step 1" }] }],
			},
			[[]],
		],
	])("make %s fail with nothing saved when the project is not the user's", async (name, args, results) => {
		const queries = useDb(results);

		const res = await callTool(name, args);

		expect(res).toEqual({
			content: [{ type: "text", text: "Project not found" }],
			isError: true,
		});
		expect(writes(queries)).toEqual([]);
	});
});

describe("a project's Parent", () => {
	it.each([
		["Goal", { goalId: GOAL_ID }, "goals", "Goal not found"],
		[
			"project",
			{ parentProjectId: PARENT_ID },
			"projects",
			"Parent project not found",
		],
	])("is refused before any write when the %s is not the user's", async (_name, parent, table, message) => {
		const lookup = {
			op: "select",
			table,
			params: [Object.values(parent)[0], "user-1"],
		};

		let queries = useDb([[]]);
		await expect(createProject(project(parent), "user-1")).rejects.toThrow(
			message,
		);
		expect(queries).toMatchObject([lookup]);

		queries = useDb([[{ goalId: null, parentProjectId: null }], []]);
		await expect(updateProject(PROJECT_ID, parent, "user-1")).rejects.toThrow(
			message,
		);
		expect(queries.slice(1)).toMatchObject([lookup]);

		queries = useDb([[]]);
		const res = await callTool("focus_create_project", {
			name: "Reports",
			color: "#10b981",
			...parent,
		});
		expect(res).toMatchObject({
			content: [{ text: `Error creating project: ${message}` }],
			isError: true,
		});
		expect(writes(queries)).toEqual([]);
	});

	it("can be sent back unchanged, even when that Parent was deleted", async () => {
		const queries = useDb([[{ goalId: null, parentProjectId: PARENT_ID }]]);

		await updateProject(
			PROJECT_ID,
			{ name: "Renamed", goalId: null, parentProjectId: PARENT_ID },
			"user-1",
		);

		expect(queries[1]).toMatchObject({ op: "update", table: "projects" });
	});

	it("can be cleared without a lookup", async () => {
		const queries = useDb([]);

		await updateProject(
			PROJECT_ID,
			{ goalId: null, parentProjectId: null },
			"user-1",
		);

		expect(queries[0]).toMatchObject({
			op: "update",
			values: { goalId: null, parentProjectId: null },
		});
	});
});

describe("deleteProject", () => {
	it("moves other users' tasks out of the project and deletes only the user's own", async () => {
		const queries = useDb([[{ id: PROJECT_ID }]]);

		await deleteProject(PROJECT_ID, "user-1");

		const [subtasks, others, own, deletedProject] = writes(queries);
		// Deleting a task cascades to its subtasks, so theirs are detached first.
		expect(subtasks).toMatchObject({
			op: "update",
			table: "tasks",
			values: { parent_id: null },
		});
		expect(subtasks.where).toContain(
			'"tasks"."user_id" is distinct from $1 and "tasks"."parent_id" in',
		);
		expect(others).toMatchObject({
			op: "update",
			table: "tasks",
			values: { project_id: null },
			where:
				'("tasks"."project_id" = $1 and "tasks"."user_id" is distinct from $2)',
			params: [PROJECT_ID, "user-1"],
		});
		expect(own).toMatchObject({
			op: "delete",
			table: "tasks",
			where: '("tasks"."project_id" = $1 and "tasks"."user_id" = $2)',
			params: [PROJECT_ID, "user-1"],
		});
		expect(deletedProject).toMatchObject({ op: "delete", table: "projects" });
	});

	it("writes nothing for a project the user cannot reach", async () => {
		const queries = useDb([]);

		await deleteProject(PROJECT_ID, "user-1");

		expect(writes(queries)).toEqual([]);
	});
});

describe("deleteTask", () => {
	it("makes other users' subtasks top-level before the task is deleted", async () => {
		const queries = useDb([[{ title: "Write the report" }]]);

		await deleteTask(TASK_ID, "user-1");

		const [subtasks, deleted] = writes(queries);
		expect(subtasks).toMatchObject({
			op: "update",
			table: "tasks",
			values: { parent_id: null },
		});
		expect(subtasks.where).toContain(
			'"tasks"."user_id" is distinct from $1 and "tasks"."parent_id" in',
		);
		expect(subtasks.params).toEqual(["user-1", TASK_ID, "user-1", "user-1"]);
		expect(deleted).toMatchObject({
			op: "delete",
			table: "tasks",
			params: [TASK_ID, "user-1"],
		});
	});
});

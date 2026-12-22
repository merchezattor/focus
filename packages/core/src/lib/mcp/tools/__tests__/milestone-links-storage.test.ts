import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	createRecordingDb,
	type RecordedQuery,
} from "../../../__tests__/helpers/recording-db";

// The real MCP handler, storage and link code run on a recording db, so these
// tests see the rows MCP writes: the same milestone_links rows the REST route
// writes and the Milestones page and the Map read.
const h = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("../../../../db", () => ({ getDb: () => h.db }));
vi.mock("../../../actions", () => ({ logAction: vi.fn() }));

import { focusCreateMilestone, focusUpdateMilestone } from "../milestones";

const USER = "user-123";
const MILESTONE = "11111111-1111-4111-8111-111111111111";
const GOAL_A = "22222222-2222-4222-8222-222222222222";
const PROJECT_A = "44444444-4444-4444-8444-444444444444";
const GROUP_A = "55555555-5555-4555-8555-555555555555";

const context = {
	user: {
		id: USER,
		name: "Test User",
		email: "test@example.com",
		emailVerified: true,
		image: null,
		createdAt: new Date(),
		updatedAt: new Date(),
	},
	actorType: "agent" as const,
	tokenName: "hermes",
};

function use(results: unknown[] = []) {
	const rec = createRecordingDb(results);
	h.db = rec.db;
	return rec.queries;
}

const ops = (queries: RecordedQuery[]) =>
	queries.map((q) => `${q.op} ${q.table}`);

beforeEach(() => {
	vi.clearAllMocks();
});

describe("Milestone links written through MCP", () => {
	it("a Milestone created through MCP with links writes its link rows to milestone_links in the Milestone's transaction", async () => {
		const queries = use([
			[],
			[{ id: "owned" }],
			[{ id: GOAL_A }],
			[{ id: PROJECT_A }, { id: GROUP_A }],
		]);

		const result = await focusCreateMilestone(
			{
				title: "Move to Japan",
				targetDate: "2027-09-01T00:00:00.000Z",
				goalIds: [GOAL_A],
				projectIds: [PROJECT_A, GROUP_A],
			},
			context,
		);

		expect(result.isError).toBeUndefined();
		expect(ops(queries)).toEqual([
			"insert milestones",
			"select milestones",
			"select goals",
			"select projects",
			"delete milestone_links",
			"insert milestone_links",
		]);
		const rows = queries.at(-1)?.values as Array<Record<string, unknown>>;
		expect(rows.map((r) => [r.goalId, r.projectId])).toEqual([
			[GOAL_A, null],
			[null, PROJECT_A],
			[null, GROUP_A],
		]);
		for (const row of rows) expect(row.userId).toBe(USER);
		expect(queries.some((q) => q.rolledBack)).toBe(false);
	});

	it("a Milestone created through MCP without links writes no link rows", async () => {
		const queries = use();

		const result = await focusCreateMilestone(
			{ title: "Move to Japan", targetDate: "2027-09-01T00:00:00.000Z" },
			context,
		);

		expect(result.isError).toBeUndefined();
		expect(ops(queries)).toEqual(["insert milestones"]);
	});

	it("an MCP update with only goalIds deletes and rewrites only the Goal links", async () => {
		const queries = use([
			[{ title: "T" }],
			[{ id: MILESTONE }],
			[{ id: GOAL_A }],
		]);

		await focusUpdateMilestone({ id: MILESTONE, goalIds: [GOAL_A] }, context);

		expect(ops(queries)).toEqual([
			"update milestones",
			"select milestones",
			"select goals",
			"delete milestone_links",
			"insert milestone_links",
		]);
		const del = queries.find((q) => q.op === "delete");
		expect(del?.where).toContain('"milestone_links"."goal_id" is not null');
		expect(del?.where).not.toContain("project_id");
	});

	it("an MCP update with only projectIds deletes and rewrites only the Project links", async () => {
		const queries = use([
			[{ title: "T" }],
			[{ id: MILESTONE }],
			[{ id: GROUP_A }],
		]);

		await focusUpdateMilestone(
			{ id: MILESTONE, projectIds: [GROUP_A] },
			context,
		);

		const del = queries.find((q) => q.op === "delete");
		expect(del?.where).toContain('"milestone_links"."project_id" is not null');
		expect(del?.where).not.toContain("goal_id");
		const rows = queries.at(-1)?.values as Array<Record<string, unknown>>;
		expect(rows.map((r) => [r.goalId, r.projectId])).toEqual([[null, GROUP_A]]);
	});

	it("an MCP update with an empty projectIds clears only the Project links", async () => {
		const queries = use([[{ title: "T" }], [{ id: MILESTONE }]]);

		await focusUpdateMilestone({ id: MILESTONE, projectIds: [] }, context);

		expect(ops(queries)).toEqual([
			"update milestones",
			"select milestones",
			"delete milestone_links",
		]);
		const del = queries.find((q) => q.op === "delete");
		expect(del?.where).toContain('"milestone_links"."project_id" is not null');
		expect(del?.where).not.toContain("goal_id");
	});

	it("an MCP update with an empty goalIds clears only the Goal links", async () => {
		const queries = use([[{ title: "T" }], [{ id: MILESTONE }]]);

		await focusUpdateMilestone({ id: MILESTONE, goalIds: [] }, context);

		const del = queries.find((q) => q.op === "delete");
		expect(del?.where).toContain('"milestone_links"."goal_id" is not null');
		expect(del?.where).not.toContain("project_id");
	});

	it("an MCP update that omits both lists touches no link rows", async () => {
		const queries = use([[{ title: "New" }]]);

		await focusUpdateMilestone({ id: MILESTONE, title: "New" }, context);

		expect(ops(queries)).toEqual(["update milestones"]);
	});
});

describe("Milestone links refused through MCP", () => {
	it("an MCP create naming another user's Goal rolls back the Milestone and writes no link", async () => {
		// The Goal lookup is scoped to the user, so a foreign Goal is not found.
		const queries = use([[], [{ id: "owned" }], []]);

		const result = await focusCreateMilestone(
			{
				title: "Move to Japan",
				targetDate: "2027-09-01T00:00:00.000Z",
				goalIds: [GOAL_A],
			},
			context,
		);

		expect(result.isError).toBe(true);
		expect(result.content[0]?.text).toContain("Nothing was saved");
		const goalLookup = queries.find((q) => q.table === "goals");
		expect(goalLookup?.where).toContain('"goals"."user_id"');
		expect(goalLookup?.params).toContain(USER);
		const writes = queries.filter((q) => q.op !== "select");
		expect(ops(writes)).toEqual(["insert milestones"]);
		expect(writes.every((q) => q.rolledBack)).toBe(true);
	});

	it("an MCP update naming an unknown Project rolls back the Milestone change", async () => {
		const queries = use([[{ title: "T" }], [{ id: MILESTONE }], []]);

		const result = await focusUpdateMilestone(
			{ id: MILESTONE, title: "Renamed", projectIds: [PROJECT_A] },
			context,
		);

		expect(result.isError).toBe(true);
		expect(result.content[0]?.text).toContain("Nothing was saved");
		const lookup = queries.find((q) => q.table === "projects");
		expect(lookup?.where).toContain('"projects"."user_id"');
		const writes = queries.filter((q) => q.op !== "select");
		expect(ops(writes)).toEqual(["update milestones"]);
		expect(writes.every((q) => q.rolledBack)).toBe(true);
	});

	it("an MCP update of another user's Milestone writes no link", async () => {
		const queries = use([[], []]);

		const result = await focusUpdateMilestone(
			{ id: MILESTONE, goalIds: [GOAL_A] },
			context,
		);

		expect(result.isError).toBe(true);
		expect(queries.some((q) => q.op === "delete" || q.op === "insert")).toBe(
			false,
		);
	});
});

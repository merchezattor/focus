import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRecordingDb, type RecordedQuery } from "./helpers/recording-db";

const h = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("../../db", () => ({ getDb: () => h.db }));
vi.mock("../actions", () => ({ logAction: vi.fn() }));

import type { Milestone } from "../../types";
import { logAction } from "../actions";
import {
	MilestoneLinkTargetNotFoundError,
	MilestoneNotFoundError,
	readMilestoneLinks,
	replaceMilestoneLinks,
} from "../milestone-links";
import {
	createMilestone,
	deleteGoal,
	deleteMilestone,
	deleteProject,
	updateMilestone,
} from "../storage";

const USER = "user-123";
const MILESTONE = "11111111-1111-4111-8111-111111111111";
const GOAL_A = "22222222-2222-4222-8222-222222222222";
const GOAL_B = "33333333-3333-4333-8333-333333333333";
const PROJECT_A = "44444444-4444-4444-8444-444444444444";
const GROUP_A = "55555555-5555-4555-8555-555555555555";

function use(results: unknown[] = []) {
	const rec = createRecordingDb(results);
	h.db = rec.db;
	return rec.queries;
}

const ops = (queries: RecordedQuery[]) =>
	queries.map((q) => `${q.op} ${q.table}`);

const milestone: Milestone = {
	id: MILESTONE,
	title: "Moving to Japan",
	description: undefined,
	targetDate: new Date("2027-09-01T00:00:00Z"),
	createdAt: new Date("2026-12-01T00:00:00Z"),
	updatedAt: new Date("2026-12-01T00:00:00Z"),
};

beforeEach(() => {
	vi.clearAllMocks();
});

describe("replaceMilestoneLinks", () => {
	it("replaces a Milestone's links: deletes the old rows and inserts one per Goal and Project", async () => {
		const queries = use([
			[{ id: MILESTONE }],
			[{ id: GOAL_A }, { id: GOAL_B }],
			[{ id: PROJECT_A }, { id: GROUP_A }],
		]);

		await replaceMilestoneLinks(
			h.db as never,
			MILESTONE,
			{ goalIds: [GOAL_A, GOAL_B], projectIds: [PROJECT_A, GROUP_A] },
			USER,
		);

		expect(ops(queries)).toEqual([
			"select milestones",
			"select goals",
			"select projects",
			"delete milestone_links",
			"insert milestone_links",
		]);
		const rows = queries[4].values as Array<Record<string, unknown>>;
		expect(rows).toHaveLength(4);
		expect(rows.map((r) => [r.goalId ?? null, r.projectId ?? null])).toEqual([
			[GOAL_A, null],
			[GOAL_B, null],
			[null, PROJECT_A],
			[null, GROUP_A],
		]);
		for (const row of rows) {
			expect(row).toMatchObject({ milestoneId: MILESTONE, userId: USER });
		}
	});

	it("writes no link rows for a Milestone with no links", async () => {
		const queries = use([[{ id: MILESTONE }]]);

		await replaceMilestoneLinks(
			h.db as never,
			MILESTONE,
			{ goalIds: [], projectIds: [] },
			USER,
		);

		expect(ops(queries)).toEqual([
			"select milestones",
			"delete milestone_links",
		]);
	});

	it("replaces only the Goal links when only goalIds is given, keeping the Project links", async () => {
		const queries = use([[{ id: MILESTONE }], [{ id: GOAL_A }]]);

		await replaceMilestoneLinks(
			h.db as never,
			MILESTONE,
			{ goalIds: [GOAL_A] },
			USER,
		);

		expect(ops(queries)).toEqual([
			"select milestones",
			"select goals",
			"delete milestone_links",
			"insert milestone_links",
		]);
		const del = queries.find((q) => q.op === "delete");
		expect(del?.where).toContain('"milestone_links"."goal_id" is not null');
		expect(del?.where).not.toContain("project_id");
		const rows = queries.at(-1)?.values as Array<Record<string, unknown>>;
		expect(rows.map((r) => r.goalId)).toEqual([GOAL_A]);
		expect(rows.map((r) => r.projectId)).toEqual([null]);
	});

	it("replaces only the Project links when only projectIds is given, keeping the Goal links", async () => {
		const queries = use([[{ id: MILESTONE }], [{ id: PROJECT_A }]]);

		await replaceMilestoneLinks(
			h.db as never,
			MILESTONE,
			{ projectIds: [PROJECT_A] },
			USER,
		);

		expect(ops(queries)).toEqual([
			"select milestones",
			"select projects",
			"delete milestone_links",
			"insert milestone_links",
		]);
		const del = queries.find((q) => q.op === "delete");
		expect(del?.where).toContain('"milestone_links"."project_id" is not null');
		expect(del?.where).not.toContain("goal_id");
	});

	it("leaves every link alone when neither list is given", async () => {
		const queries = use();

		await replaceMilestoneLinks(h.db as never, MILESTONE, {}, USER);

		expect(queries).toEqual([]);
	});

	it("clears only the Goal links for an explicit empty goalIds", async () => {
		const queries = use([[{ id: MILESTONE }]]);

		await replaceMilestoneLinks(
			h.db as never,
			MILESTONE,
			{ goalIds: [] },
			USER,
		);

		expect(ops(queries)).toEqual([
			"select milestones",
			"delete milestone_links",
		]);
		const del = queries.find((q) => q.op === "delete");
		expect(del?.where).toContain('"milestone_links"."goal_id" is not null');
		expect(del?.where).not.toContain("project_id");
	});

	it("ignores a repeated id", async () => {
		const queries = use([[{ id: MILESTONE }], [{ id: GOAL_A }]]);

		await replaceMilestoneLinks(
			h.db as never,
			MILESTONE,
			{ goalIds: [GOAL_A, GOAL_A], projectIds: [] },
			USER,
		);

		expect(queries.at(-1)?.values).toHaveLength(1);
	});

	it("replacing one Milestone's links touches only that Milestone's rows", async () => {
		const queries = use([[{ id: MILESTONE }], [{ id: GOAL_A }]]);

		await replaceMilestoneLinks(
			h.db as never,
			MILESTONE,
			{ goalIds: [GOAL_A], projectIds: [] },
			USER,
		);

		const del = queries.find((q) => q.op === "delete");
		expect(del?.where).toContain('"milestone_links"."milestone_id" = $1');
		expect(del?.where).toContain('"milestone_links"."user_id" = $2');
		expect(del?.params).toEqual([MILESTONE, USER]);
	});

	it("refuses a link to another user's Goal and writes nothing", async () => {
		// The Goal lookup is scoped to the user, so another user's Goal is not found.
		const queries = use([[{ id: MILESTONE }], []]);

		await expect(
			replaceMilestoneLinks(
				h.db as never,
				MILESTONE,
				{ goalIds: [GOAL_A], projectIds: [] },
				USER,
			),
		).rejects.toBeInstanceOf(MilestoneLinkTargetNotFoundError);

		const goalLookup = queries.find((q) => q.table === "goals");
		expect(goalLookup?.where).toContain('"goals"."user_id"');
		expect(goalLookup?.params).toContain(USER);
		expect(queries.some((q) => q.op === "delete" || q.op === "insert")).toBe(
			false,
		);
	});

	it("refuses a link to another user's Project or Group and writes nothing", async () => {
		const queries = use([[{ id: MILESTONE }], [{ id: PROJECT_A }]]);

		await expect(
			replaceMilestoneLinks(
				h.db as never,
				MILESTONE,
				{ goalIds: [], projectIds: [PROJECT_A, GROUP_A] },
				USER,
			),
		).rejects.toBeInstanceOf(MilestoneLinkTargetNotFoundError);

		const lookup = queries.find((q) => q.table === "projects");
		expect(lookup?.where).toContain('"projects"."user_id"');
		expect(lookup?.params).toContain(USER);
		expect(queries.some((q) => q.op === "delete" || q.op === "insert")).toBe(
			false,
		);
	});

	it("refuses to link another user's Milestone", async () => {
		const queries = use([[]]);

		await expect(
			replaceMilestoneLinks(
				h.db as never,
				MILESTONE,
				{ goalIds: [GOAL_A], projectIds: [] },
				USER,
			),
		).rejects.toBeInstanceOf(MilestoneNotFoundError);

		expect(queries[0].where).toContain('"milestones"."user_id"');
		expect(queries[0].params).toContain(USER);
		expect(ops(queries)).toEqual(["select milestones"]);
	});
});

describe("readMilestoneLinks", () => {
	it("reads only the signed-in user's links, grouped by Milestone", async () => {
		const queries = use([
			[
				{ milestoneId: MILESTONE, goalId: GOAL_A, projectId: null },
				{ milestoneId: MILESTONE, goalId: null, projectId: PROJECT_A },
				{ milestoneId: "other", goalId: GOAL_A, projectId: null },
			],
		]);

		const links = await readMilestoneLinks(USER);

		expect(queries[0].table).toBe("milestone_links");
		expect(queries[0].where).toContain('"milestone_links"."user_id" = $1');
		expect(queries[0].params).toEqual([USER]);
		expect(links).toEqual({
			[MILESTONE]: { goalIds: [GOAL_A], projectIds: [PROJECT_A] },
			other: { goalIds: [GOAL_A], projectIds: [] },
		});
	});
});

describe("Milestone writes with links", () => {
	it("creates the Milestone and its links in one transaction", async () => {
		const queries = use([[], [{ id: MILESTONE }], [{ id: GOAL_A }]]);
		const transaction = vi.spyOn(h.db as { transaction: never }, "transaction");

		await createMilestone(milestone, USER, "user", "web", {
			goalIds: [GOAL_A],
			projectIds: [],
		});

		expect(transaction).toHaveBeenCalledOnce();
		expect(ops(queries)).toEqual([
			"insert milestones",
			"select milestones",
			"select goals",
			"delete milestone_links",
			"insert milestone_links",
		]);
		expect(logAction).toHaveBeenCalledWith(
			expect.objectContaining({
				changes: { title: milestone.title, goalIds: [GOAL_A], projectIds: [] },
			}),
		);
	});

	it("creates a Milestone without links exactly as before, outside a transaction", async () => {
		const queries = use();
		const transaction = vi.spyOn(h.db as { transaction: never }, "transaction");

		await createMilestone(milestone, USER);

		expect(transaction).not.toHaveBeenCalled();
		expect(ops(queries)).toEqual(["insert milestones"]);
	});

	it("updates a Milestone without links exactly as before, leaving its links alone", async () => {
		const queries = use([[{ title: "New" }]]);

		await updateMilestone(MILESTONE, { title: "New" }, USER);

		expect(ops(queries)).toEqual(["update milestones"]);
	});

	it("saves the links of an update even when no other field changed, and bumps updatedAt", async () => {
		const queries = use([[{ title: "T" }], [{ id: MILESTONE }], []]);

		await updateMilestone(MILESTONE, {}, USER, "user", "web", {
			goalIds: [],
			projectIds: [],
		});

		expect(ops(queries)).toEqual([
			"update milestones",
			"select milestones",
			"delete milestone_links",
		]);
		expect(queries[0].values).toHaveProperty("updatedAt");
	});

	it("rejects an update whose links name another user's Goal", async () => {
		use([[{ title: "T" }], [{ id: MILESTONE }], []]);

		await expect(
			updateMilestone(MILESTONE, {}, USER, "user", "web", {
				goalIds: [GOAL_A],
				projectIds: [],
			}),
		).rejects.toBeInstanceOf(MilestoneLinkTargetNotFoundError);
	});
});

describe("deleting the sides of a link", () => {
	it("deleting a Goal deletes only from goals", async () => {
		const queries = use([[{ name: "Japan" }]]);
		await deleteGoal(GOAL_A, USER);
		expect(ops(queries)).toEqual(["delete goals"]);
	});

	it("deleting a Project deletes only its tasks and the project", async () => {
		const queries = use([[{ id: PROJECT_A }], [], [], [], [{ name: "N3" }]]);
		await deleteProject(PROJECT_A, USER);
		expect(ops(queries)).toEqual([
			"select projects",
			// Other users' tasks are moved out first.
			"update tasks",
			"update tasks",
			"delete tasks",
			"delete projects",
		]);
	});

	it("deleting a Milestone deletes only from milestones", async () => {
		const queries = use([[{ title: "Japan" }]]);
		await deleteMilestone(MILESTONE, USER);
		expect(ops(queries)).toEqual(["delete milestones"]);
	});
});

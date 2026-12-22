import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Milestone } from "../../../../types";

const mockReadMilestones = vi.fn();
const mockCreateMilestone = vi.fn();
const mockUpdateMilestone = vi.fn();
const mockDeleteMilestone = vi.fn();
const mockReadGoals = vi.fn();
const mockReadProjects = vi.fn();
const mockReadMilestoneLinks = vi.fn();

vi.mock("../../../storage", () => ({
	readMilestones: (...args: unknown[]) => mockReadMilestones(...args),
	createMilestone: (...args: unknown[]) => mockCreateMilestone(...args),
	updateMilestone: (...args: unknown[]) => mockUpdateMilestone(...args),
	deleteMilestone: (...args: unknown[]) => mockDeleteMilestone(...args),
	readGoals: (...args: unknown[]) => mockReadGoals(...args),
	readProjects: (...args: unknown[]) => mockReadProjects(...args),
}));

// The real error class, so the handler's instanceof check is the one shipped.
vi.mock("../../../milestone-links", async (importActual) => ({
	...(await importActual<typeof import("../../../milestone-links")>()),
	readMilestoneLinks: (...args: unknown[]) => mockReadMilestoneLinks(...args),
}));

import { MilestoneLinkTargetNotFoundError } from "../../../milestone-links";
import {
	focusCreateMilestone,
	focusDeleteMilestone,
	focusListMilestones,
	focusUpdateMilestone,
} from "../milestones";

const MILESTONE_ID = "550e8400-e29b-41d4-a716-446655440000";
const OTHER_MILESTONE_ID = "660e8400-e29b-41d4-a716-446655440000";
const GOAL_A = "22222222-2222-4222-8222-222222222222";
const GOAL_B = "33333333-3333-4333-8333-333333333333";
const PROJECT_A = "44444444-4444-4444-8444-444444444444";
const GROUP_A = "55555555-5555-4555-8555-555555555555";

describe("MCP Milestone Tools", () => {
	const mockContext = {
		user: {
			id: "user-123",
			name: "Test User",
			email: "test@example.com",
			emailVerified: true,
			image: null,
			createdAt: new Date(),
			updatedAt: new Date(),
		},
		actorType: "agent" as const,
		tokenName: "test-token",
	};

	const mockMilestones: Milestone[] = [
		{
			id: MILESTONE_ID,
			title: "Promotion",
			description: "Staff engineer promotion",
			targetDate: new Date("2026-06-01T00:00:00.000Z"),
			createdAt: new Date("2026-01-01T00:00:00.000Z"),
			updatedAt: new Date("2026-01-02T00:00:00.000Z"),
		},
		{
			id: OTHER_MILESTONE_ID,
			title: "Unlinked",
			description: undefined,
			targetDate: new Date("2026-07-01T00:00:00.000Z"),
			createdAt: new Date("2026-01-01T00:00:00.000Z"),
			updatedAt: new Date("2026-01-02T00:00:00.000Z"),
		},
	];

	const parse = (result: { content: Array<{ text: string }> }) =>
		JSON.parse(result.content[0]?.text ?? "{}");

	beforeEach(() => {
		vi.clearAllMocks();
		mockReadMilestones.mockResolvedValue(mockMilestones);
		mockReadMilestoneLinks.mockResolvedValue({});
		mockReadGoals.mockResolvedValue([]);
		mockReadProjects.mockResolvedValue([]);
		mockCreateMilestone.mockResolvedValue(undefined);
		mockUpdateMilestone.mockResolvedValue(undefined);
		mockDeleteMilestone.mockResolvedValue(undefined);
	});

	it("lists milestones", async () => {
		const result = await focusListMilestones({}, mockContext);

		expect(mockReadMilestones).toHaveBeenCalledWith("user-123");
		expect(result.isError).toBeUndefined();
		expect(parse(result)).toMatchObject({
			success: true,
			data: expect.arrayContaining([
				expect.objectContaining({ title: "Promotion" }),
			]),
		});
	});

	it("lists each Milestone's linked Goals and Projects with their names", async () => {
		mockReadMilestoneLinks.mockResolvedValue({
			[MILESTONE_ID]: {
				goalIds: [GOAL_B, GOAL_A],
				projectIds: [GROUP_A, PROJECT_A],
			},
		});
		mockReadGoals.mockResolvedValue([
			{ id: GOAL_A, name: "Japan" },
			{ id: GOAL_B, name: "Career" },
		]);
		// An archived Project and a Group are Projects here, same as any other.
		mockReadProjects.mockResolvedValue([
			{ id: PROJECT_A, name: "N3 exam", status: "archived" },
			{ id: GROUP_A, name: "Visa", kind: "group" },
		]);

		const result = await focusListMilestones({}, mockContext);

		expect(mockReadMilestoneLinks).toHaveBeenCalledWith("user-123");
		expect(mockReadGoals).toHaveBeenCalledWith("user-123");
		expect(mockReadProjects).toHaveBeenCalledWith("user-123");
		const linked = parse(result).data.find(
			(m: { id: string }) => m.id === MILESTONE_ID,
		);
		expect(linked.goals).toEqual([
			{ id: GOAL_B, name: "Career" },
			{ id: GOAL_A, name: "Japan" },
		]);
		expect(linked.projects).toEqual([
			{ id: PROJECT_A, name: "N3 exam" },
			{ id: GROUP_A, name: "Visa" },
		]);
	});

	it("lists an unlinked Milestone with empty goals and projects", async () => {
		const result = await focusListMilestones({}, mockContext);

		const unlinked = parse(result).data.find(
			(m: { id: string }) => m.id === OTHER_MILESTONE_ID,
		);
		expect(unlinked.goals).toEqual([]);
		expect(unlinked.projects).toEqual([]);
	});

	it("creates milestones", async () => {
		const result = await focusCreateMilestone(
			{
				title: "Move to Japan",
				description: "Relocation milestone",
				targetDate: "2026-09-01T00:00:00.000Z",
			},
			mockContext,
		);

		expect(mockCreateMilestone).toHaveBeenCalledOnce();
		expect(parse(result)).toMatchObject({
			success: true,
			data: expect.objectContaining({ title: "Move to Japan" }),
		});
	});

	it("creates a Milestone with the given Goal and Project links", async () => {
		const result = await focusCreateMilestone(
			{
				title: "Move to Japan",
				targetDate: "2026-09-01T00:00:00.000Z",
				goalIds: [GOAL_A],
				projectIds: [PROJECT_A, GROUP_A],
			},
			mockContext,
		);

		expect(mockCreateMilestone).toHaveBeenCalledWith(
			expect.objectContaining({ title: "Move to Japan" }),
			"user-123",
			"agent",
			"test-token",
			{ goalIds: [GOAL_A], projectIds: [PROJECT_A, GROUP_A] },
		);
		expect(parse(result).data).toMatchObject({
			goalIds: [GOAL_A],
			projectIds: [PROJECT_A, GROUP_A],
		});
	});

	it("reports an id sent twice once when it creates a Milestone with links", async () => {
		const result = await focusCreateMilestone(
			{
				title: "Move to Japan",
				targetDate: "2026-09-01T00:00:00.000Z",
				goalIds: [GOAL_A, GOAL_A],
				projectIds: [PROJECT_A, GROUP_A, PROJECT_A],
			},
			mockContext,
		);

		expect(parse(result).data).toMatchObject({
			goalIds: [GOAL_A],
			projectIds: [PROJECT_A, GROUP_A],
		});
		expect(mockCreateMilestone.mock.calls[0]?.[4]).toEqual({
			goalIds: [GOAL_A],
			projectIds: [PROJECT_A, GROUP_A],
		});
	});

	it("creates a Milestone without links when neither list is given", async () => {
		const result = await focusCreateMilestone(
			{ title: "Move to Japan", targetDate: "2026-09-01T00:00:00.000Z" },
			mockContext,
		);

		expect(mockCreateMilestone.mock.calls[0]?.[4]).toBeUndefined();
		expect(parse(result).data).toMatchObject({ goalIds: [], projectIds: [] });
	});

	it("refuses a create whose links name an unknown or another user's Goal, saying nothing was saved", async () => {
		mockCreateMilestone.mockRejectedValue(
			new MilestoneLinkTargetNotFoundError(),
		);

		const result = await focusCreateMilestone(
			{
				title: "Move to Japan",
				targetDate: "2026-09-01T00:00:00.000Z",
				goalIds: [GOAL_A],
			},
			mockContext,
		);

		expect(result.isError).toBe(true);
		const text = result.content[0]?.text ?? "";
		expect(text).toContain("Goal or project not found");
		expect(text).toContain("Nothing was saved");
		expect(text).not.toContain('"success"');
	});

	it("updates milestones", async () => {
		const result = await focusUpdateMilestone(
			{ id: MILESTONE_ID, title: "Updated milestone" },
			mockContext,
		);

		expect(mockUpdateMilestone).toHaveBeenCalledWith(
			MILESTONE_ID,
			expect.objectContaining({ title: "Updated milestone" }),
			"user-123",
			"agent",
			"test-token",
			undefined,
		);
		expect(parse(result)).toMatchObject({ success: true });
	});

	it("replaces both kinds of link when both lists are given", async () => {
		await focusUpdateMilestone(
			{ id: MILESTONE_ID, goalIds: [GOAL_A], projectIds: [PROJECT_A] },
			mockContext,
		);

		expect(mockUpdateMilestone.mock.calls[0]?.[5]).toEqual({
			goalIds: [GOAL_A],
			projectIds: [PROJECT_A],
		});
	});

	it("replaces only the Goal links when only goalIds is given", async () => {
		const result = await focusUpdateMilestone(
			{ id: MILESTONE_ID, goalIds: [GOAL_A, GOAL_B] },
			mockContext,
		);

		const links = mockUpdateMilestone.mock.calls[0]?.[5];
		expect(links.goalIds).toEqual([GOAL_A, GOAL_B]);
		expect(links.projectIds).toBeUndefined();
		expect(parse(result).data).toMatchObject({ goalIds: [GOAL_A, GOAL_B] });
	});

	it("reports an id sent twice once, and only the lists sent, when it updates links", async () => {
		const result = await focusUpdateMilestone(
			{ id: MILESTONE_ID, goalIds: [GOAL_A, GOAL_B, GOAL_A] },
			mockContext,
		);

		expect(parse(result).data).toEqual({
			id: MILESTONE_ID,
			goalIds: [GOAL_A, GOAL_B],
		});
		expect(mockUpdateMilestone.mock.calls[0]?.[5].goalIds).toEqual([
			GOAL_A,
			GOAL_B,
		]);
	});

	it("replaces only the Project links when only projectIds is given", async () => {
		await focusUpdateMilestone(
			{ id: MILESTONE_ID, projectIds: [GROUP_A] },
			mockContext,
		);

		const links = mockUpdateMilestone.mock.calls[0]?.[5];
		expect(links.projectIds).toEqual([GROUP_A]);
		expect(links.goalIds).toBeUndefined();
	});

	it("clears the Goal links for an empty goalIds and leaves the Project links", async () => {
		await focusUpdateMilestone({ id: MILESTONE_ID, goalIds: [] }, mockContext);

		const links = mockUpdateMilestone.mock.calls[0]?.[5];
		expect(links.goalIds).toEqual([]);
		expect(links.projectIds).toBeUndefined();
	});

	it("clears the Project links for an empty projectIds and leaves the Goal links", async () => {
		await focusUpdateMilestone(
			{ id: MILESTONE_ID, projectIds: [] },
			mockContext,
		);

		const links = mockUpdateMilestone.mock.calls[0]?.[5];
		expect(links.projectIds).toEqual([]);
		expect(links.goalIds).toBeUndefined();
	});

	it("leaves every link unchanged when an update omits both lists", async () => {
		await focusUpdateMilestone(
			{ id: MILESTONE_ID, title: "Renamed" },
			mockContext,
		);

		// Not an empty object: storage would take that as a links write.
		expect(mockUpdateMilestone.mock.calls[0]?.[5]).toBeUndefined();
	});

	it("refuses an update whose projectIds name an unknown or another user's Project", async () => {
		mockUpdateMilestone.mockRejectedValue(
			new MilestoneLinkTargetNotFoundError(),
		);

		const result = await focusUpdateMilestone(
			{ id: MILESTONE_ID, projectIds: [PROJECT_A] },
			mockContext,
		);

		expect(result.isError).toBe(true);
		const text = result.content[0]?.text ?? "";
		expect(text).toContain("Error updating milestone");
		expect(text).toContain("Goal or project not found");
		expect(text).toContain("Nothing was saved");
	});

	it("deletes milestones", async () => {
		const result = await focusDeleteMilestone(
			{ id: MILESTONE_ID },
			mockContext,
		);

		expect(mockDeleteMilestone).toHaveBeenCalledWith(
			MILESTONE_ID,
			"user-123",
			"agent",
			"test-token",
		);
		expect(parse(result)).toMatchObject({ success: true, id: MILESTONE_ID });
	});
});

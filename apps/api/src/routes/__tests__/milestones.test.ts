import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
	const defaultAuth = {
		user: {
			id: "user-123",
			name: "",
			email: "a@b.c",
			emailVerified: true,
			image: null,
			createdAt: new Date(),
			updatedAt: new Date(),
		},
		actorType: "user" as const,
		tokenName: "web",
	};
	const state: { auth: typeof defaultAuth | null } = { auth: defaultAuth };
	return {
		state,
		defaultAuth,
		storage: {
			readMilestones: vi.fn(),
			createMilestone: vi.fn(),
			updateMilestone: vi.fn(),
			deleteMilestone: vi.fn(),
		},
		links: {
			readMilestoneLinks: vi.fn(),
		},
	};
});

vi.mock("../../auth-context", () => ({
	requireAuth: async (c: any, next: any) => {
		if (!h.state.auth) return c.json({ error: "Unauthorized" }, 401);
		c.set("auth", h.state.auth);
		await next();
	},
	getAuthenticatedUser: async () => h.state.auth,
}));

vi.mock("@focus/core/storage", () => h.storage);

// Keep the real error classes; replace only the read.
vi.mock("@focus/core/milestone-links", async () => {
	const actual = await vi.importActual<
		typeof import("@focus/core/milestone-links")
	>("@focus/core/milestone-links");
	return { ...actual, ...h.links };
});

const { MilestoneLinkTargetNotFoundError, MilestoneNotFoundError } =
	await import("@focus/core/milestone-links");
const { milestonesRouter } = await import("../milestones");
const app = new Hono().route("/api/milestones", milestonesRouter);

const json = (body: unknown) => ({
	method: "POST",
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify(body),
});

describe("Milestones API (Hono)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		h.state.auth = h.defaultAuth;
		h.links.readMilestoneLinks.mockResolvedValue({});
	});

	it("returns milestones for authenticated users, with no links when they have none", async () => {
		h.storage.readMilestones.mockResolvedValueOnce([
			{ id: "milestone-1", title: "Promotion" },
		]);
		const res = await app.request("/api/milestones");
		expect(res.status).toBe(200);
		expect(h.storage.readMilestones).toHaveBeenCalledWith("user-123");
		expect((await res.json()) as any).toEqual({
			milestones: [
				{ id: "milestone-1", title: "Promotion", goalIds: [], projectIds: [] },
			],
		});
	});

	it("returns each Milestone with its linked Goal and Project ids", async () => {
		h.storage.readMilestones.mockResolvedValueOnce([
			{ id: "milestone-1", title: "Japan" },
			{ id: "milestone-2", title: "Promotion" },
		]);
		h.links.readMilestoneLinks.mockResolvedValueOnce({
			"milestone-1": { goalIds: ["g1"], projectIds: ["p1", "p2"] },
		});
		const res = await app.request("/api/milestones");
		const data = (await res.json()) as any;
		expect(data.milestones).toEqual([
			{
				id: "milestone-1",
				title: "Japan",
				goalIds: ["g1"],
				projectIds: ["p1", "p2"],
			},
			{ id: "milestone-2", title: "Promotion", goalIds: [], projectIds: [] },
		]);
	});

	it("passes the signed-in user to every link read", async () => {
		h.storage.readMilestones.mockResolvedValueOnce([]);
		await app.request("/api/milestones");
		expect(h.links.readMilestoneLinks).toHaveBeenCalledWith("user-123");
	});

	it("creates milestones", async () => {
		h.storage.createMilestone.mockResolvedValueOnce(undefined);
		const res = await app.request(
			"/api/milestones",
			json({
				title: "Move to Japan",
				description: "Relocation",
				targetDate: "2026-09-01T00:00:00.000Z",
			}),
		);
		const data = (await res.json()) as any;
		expect(res.status).toBe(201);
		expect(data.milestone.title).toBe("Move to Japan");
		expect(h.storage.createMilestone).toHaveBeenCalledOnce();
	});

	it("updates milestones", async () => {
		h.storage.updateMilestone.mockResolvedValueOnce(undefined);
		const res = await app.request("/api/milestones", {
			...json({
				id: "550e8400-e29b-41d4-a716-446655440000",
				title: "Updated milestone",
			}),
			method: "PUT",
		});
		expect(res.status).toBe(200);
		expect(h.storage.updateMilestone).toHaveBeenCalledWith(
			"550e8400-e29b-41d4-a716-446655440000",
			expect.objectContaining({ title: "Updated milestone" }),
			"user-123",
			"user",
			"web",
			undefined,
		);
	});

	it("deletes milestones", async () => {
		h.storage.deleteMilestone.mockResolvedValueOnce(undefined);
		const res = await app.request(
			"/api/milestones?id=550e8400-e29b-41d4-a716-446655440000",
			{ method: "DELETE" },
		);
		expect(res.status).toBe(200);
		expect(h.storage.deleteMilestone).toHaveBeenCalledWith(
			"550e8400-e29b-41d4-a716-446655440000",
			"user-123",
			"user",
			"web",
		);
	});

	describe("links", () => {
		const GOAL = "660e8400-e29b-41d4-a716-446655440001";
		const PROJECT = "660e8400-e29b-41d4-a716-446655440002";
		const ID = "550e8400-e29b-41d4-a716-446655440000";
		const date = "2026-09-01T00:00:00.000Z";
		const put = (body: unknown) =>
			app.request("/api/milestones", { ...json(body), method: "PUT" });

		it("creates a Milestone with its linked Goals and Projects", async () => {
			h.storage.createMilestone.mockResolvedValueOnce(undefined);
			const res = await app.request(
				"/api/milestones",
				json({
					title: "Move to Japan",
					targetDate: date,
					goalIds: [GOAL],
					projectIds: [PROJECT],
				}),
			);
			expect(res.status).toBe(201);
			const data = (await res.json()) as any;
			expect(data.milestone).toMatchObject({
				goalIds: [GOAL],
				projectIds: [PROJECT],
			});
			expect(h.storage.createMilestone).toHaveBeenCalledWith(
				expect.objectContaining({ title: "Move to Japan" }),
				"user-123",
				"user",
				"web",
				{ goalIds: [GOAL], projectIds: [PROJECT] },
			);
		});

		it("creates a Milestone with no links when none are sent", async () => {
			h.storage.createMilestone.mockResolvedValueOnce(undefined);
			const res = await app.request(
				"/api/milestones",
				json({ title: "Promotion", targetDate: date }),
			);
			expect(res.status).toBe(201);
			expect(h.storage.createMilestone.mock.calls[0][4]).toEqual({
				goalIds: [],
				projectIds: [],
			});
		});

		it("does not store the links as Milestone fields", async () => {
			h.storage.createMilestone.mockResolvedValueOnce(undefined);
			await app.request(
				"/api/milestones",
				json({ title: "Japan", targetDate: date, goalIds: [GOAL] }),
			);
			expect(h.storage.createMilestone.mock.calls[0][0]).not.toHaveProperty(
				"goalIds",
			);
		});

		it("rejects a link id that is not a uuid", async () => {
			const res = await app.request(
				"/api/milestones",
				json({ title: "Japan", targetDate: date, goalIds: ["nope"] }),
			);
			expect(res.status).toBe(400);
			expect(h.storage.createMilestone).not.toHaveBeenCalled();
		});

		it("replaces a Milestone's links on update, and an empty list unlinks all", async () => {
			h.storage.updateMilestone.mockResolvedValue(undefined);

			await put({ id: ID, goalIds: [GOAL], projectIds: [PROJECT] });
			expect(h.storage.updateMilestone).toHaveBeenLastCalledWith(
				ID,
				expect.any(Object),
				"user-123",
				"user",
				"web",
				{ goalIds: [GOAL], projectIds: [PROJECT] },
			);

			await put({ id: ID, goalIds: [], projectIds: [] });
			expect(h.storage.updateMilestone).toHaveBeenLastCalledWith(
				ID,
				expect.any(Object),
				"user-123",
				"user",
				"web",
				{ goalIds: [], projectIds: [] },
			);
		});

		it("leaves the links alone when an update sends none", async () => {
			h.storage.updateMilestone.mockResolvedValueOnce(undefined);
			await put({ id: ID, title: "Renamed" });
			expect(h.storage.updateMilestone.mock.calls[0][5]).toBeUndefined();
		});

		it("replaces only the Goal links when an update sends only goalIds", async () => {
			h.storage.updateMilestone.mockResolvedValueOnce(undefined);
			await put({ id: ID, goalIds: [GOAL] });
			expect(h.storage.updateMilestone.mock.calls[0][5]).toEqual({
				goalIds: [GOAL],
			});
		});

		it("replaces only the Project links when an update sends only projectIds", async () => {
			h.storage.updateMilestone.mockResolvedValueOnce(undefined);
			await put({ id: ID, projectIds: [PROJECT] });
			expect(h.storage.updateMilestone.mock.calls[0][5]).toEqual({
				projectIds: [PROJECT],
			});
		});

		it("clears one kind of link for an explicit empty list, keeping the other", async () => {
			h.storage.updateMilestone.mockResolvedValueOnce(undefined);
			await put({ id: ID, projectIds: [] });
			expect(h.storage.updateMilestone.mock.calls[0][5]).toEqual({
				projectIds: [],
			});
		});

		it("creates a Milestone with no Project links when only goalIds is sent", async () => {
			h.storage.createMilestone.mockResolvedValueOnce(undefined);
			const res = await app.request(
				"/api/milestones",
				json({ title: "Japan", targetDate: date, goalIds: [GOAL] }),
			);
			expect(((await res.json()) as any).milestone).toMatchObject({
				goalIds: [GOAL],
				projectIds: [],
			});
			expect(h.storage.createMilestone.mock.calls[0][4]).toEqual({
				goalIds: [GOAL],
				projectIds: [],
			});
		});

		it("answers 404 when a linked Goal or Project is not the user's", async () => {
			h.storage.createMilestone.mockRejectedValueOnce(
				new MilestoneLinkTargetNotFoundError(),
			);
			const created = await app.request(
				"/api/milestones",
				json({ title: "Japan", targetDate: date, goalIds: [GOAL] }),
			);
			expect(created.status).toBe(404);

			h.storage.updateMilestone.mockRejectedValueOnce(
				new MilestoneLinkTargetNotFoundError(),
			);
			const updated = await put({ id: ID, projectIds: [PROJECT] });
			expect(updated.status).toBe(404);
		});

		it("answers 404 when linking a Milestone that is not the user's", async () => {
			h.storage.updateMilestone.mockRejectedValueOnce(
				new MilestoneNotFoundError(),
			);
			const res = await put({ id: ID, goalIds: [GOAL] });
			expect(res.status).toBe(404);
		});
	});
});

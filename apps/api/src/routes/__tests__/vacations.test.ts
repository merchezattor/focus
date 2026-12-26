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
		vacations: {
			readVacations: vi.fn(),
			createVacation: vi.fn(),
			updateVacation: vi.fn(),
			deleteVacation: vi.fn(),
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

// Keep the real error classes; replace only the storage functions.
vi.mock("@focus/core/vacations", async () => {
	const actual = await vi.importActual<typeof import("@focus/core/vacations")>(
		"@focus/core/vacations",
	);
	return { ...actual, ...h.vacations };
});

const { vacationsRouter } = await import("../vacations");
const app = new Hono().route("/api/vacations", vacationsRouter);

const send = (method: string, body?: unknown) =>
	app.request("/api/vacations", {
		method,
		headers: { "Content-Type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});

const VACATION = {
	id: "33333333-3333-4333-8333-333333333333",
	title: "Chiang Mai",
	startDate: "2026-12-24",
	endDate: "2026-12-30",
};

describe("Vacations API (Hono)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		h.state.auth = h.defaultAuth;
	});

	describe("GET /api/vacations", () => {
		it("answers the signed-in user's Vacations, in the order core returns them", async () => {
			h.vacations.readVacations.mockResolvedValueOnce([
				VACATION,
				{ ...VACATION, id: "other", title: null, startDate: "2027-01-02" },
			]);
			const res = await send("GET");
			expect(res.status).toBe(200);
			expect(h.vacations.readVacations).toHaveBeenCalledWith("user-123");
			const body = (await res.json()) as { vacations: unknown[] };
			expect(body.vacations).toEqual([
				VACATION,
				{ ...VACATION, id: "other", title: null, startDate: "2027-01-02" },
			]);
		});

		it("answers an empty list when the user has no Vacation", async () => {
			h.vacations.readVacations.mockResolvedValueOnce([]);
			const res = await send("GET");
			expect(res.status).toBe(200);
			expect(await res.json()).toEqual({ vacations: [] });
		});

		it("returns 401 when not authenticated, reading nothing", async () => {
			h.state.auth = null;
			const res = await send("GET");
			expect(res.status).toBe(401);
			expect(h.vacations.readVacations).not.toHaveBeenCalled();
		});

		it("answers 500 on an unexpected error", async () => {
			vi.spyOn(console, "error").mockImplementation(() => {});
			h.vacations.readVacations.mockRejectedValueOnce(new Error("boom"));
			const res = await send("GET");
			expect(res.status).toBe(500);
			expect(await res.json()).toEqual({ error: "Internal Server Error" });
		});
	});

	describe("writes", () => {
		it.each([
			["POST", { startDate: "2026-12-24", endDate: "2026-12-30" }],
			["PUT", { id: VACATION.id, endDate: "2026-12-31" }],
			["PATCH", { id: VACATION.id, endDate: "2026-12-31" }],
			["DELETE", undefined],
		])("offers no way to %s a Vacation: 404 and nothing written", async (method, body) => {
			const res = await send(method, body);
			expect(res.status).toBe(404);
			expect(h.vacations.createVacation).not.toHaveBeenCalled();
			expect(h.vacations.updateVacation).not.toHaveBeenCalled();
			expect(h.vacations.deleteVacation).not.toHaveBeenCalled();
		});
	});
});

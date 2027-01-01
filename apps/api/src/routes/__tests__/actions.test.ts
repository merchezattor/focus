import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRecordingDb } from "../../../../../packages/core/src/lib/__tests__/helpers/recording-db";

// The real activity functions run, with only the database faked.
const h = vi.hoisted(() => ({ db: undefined as unknown }));

vi.mock("../../auth-context", () => ({
	requireAuth: async (c: any, next: any) => {
		c.set("auth", { user: { id: "user-1" }, actorType: "user" });
		await next();
	},
}));

vi.mock("@focus/core/db", () => ({ getDb: () => h.db }));

const { actionsRouter } = await import("../actions");
const app = new Hono().route("/api/actions", actionsRouter);

const post = (body: unknown) =>
	app.request("/api/actions", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});

describe("POST /api/actions", () => {
	let queries: ReturnType<typeof createRecordingDb>["queries"];

	beforeEach(() => {
		const recording = createRecordingDb();
		h.db = recording.db;
		queries = recording.queries;
	});

	it("marks entries by id only among the caller's own", async () => {
		const res = await post({ ids: ["action-1"] });

		expect(res.status).toBe(200);
		expect(queries).toMatchObject([
			{
				op: "update",
				table: "actions",
				where: '("actions"."id" in ($1) and "actions"."user_id" = $2)',
				params: ["action-1", "user-1"],
			},
		]);
	});

	it("still marks all of the caller's entries", async () => {
		const res = await post({ markAll: true });

		expect(res.status).toBe(200);
		expect(queries).toMatchObject([
			{ op: "update", table: "actions", params: ["user-1", false] },
		]);
	});
});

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
			searchTasks: vi.fn(),
			createTask: vi.fn(),
			updateTask: vi.fn(),
			getTaskByIdForUser: vi.fn(),
			deleteTask: vi.fn(),
			addNewComments: vi.fn(),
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

const { tasksRouter } = await import("../tasks");
const app = new Hono().route("/api/tasks", tasksRouter);

const json = (body: unknown) => ({
	method: "POST",
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify(body),
});

describe("Tasks API (Hono)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		h.state.auth = h.defaultAuth;
	});

	describe("GET /api/tasks", () => {
		it("returns 401 when not authenticated", async () => {
			h.state.auth = null;
			const res = await app.request("/api/tasks");
			expect(res.status).toBe(401);
			expect(((await res.json()) as any).error).toBe("Unauthorized");
		});

		it("returns tasks for authenticated user", async () => {
			h.storage.searchTasks.mockResolvedValueOnce([
				{ id: "task-1", title: "Task 1" },
				{ id: "task-2", title: "Task 2" },
			]);
			const res = await app.request("/api/tasks");
			const data = (await res.json()) as any;
			expect(res.status).toBe(200);
			expect(data.tasks).toHaveLength(2);
			expect(h.storage.searchTasks).toHaveBeenCalledWith("user-123", {
				dueDateStr: undefined,
				lastActionType: undefined,
			});
		});

		it("lists the Cold tasks by asking storage for status cold only, which leaves out an archived task", async () => {
			h.storage.searchTasks.mockResolvedValueOnce([
				{ id: "task-1", status: "cold" },
			]);
			const res = await app.request("/api/tasks?status=cold");
			expect(res.status).toBe(200);
			expect(h.storage.searchTasks).toHaveBeenCalledWith("user-123", {
				dueDateStr: undefined,
				lastActionType: undefined,
				status: ["cold"],
			});
		});

		it("filters tasks by projectId", async () => {
			h.storage.searchTasks.mockResolvedValueOnce([
				{ id: "task-1", projectId: "project-1" },
				{ id: "task-2", projectId: "project-2" },
			]);
			const res = await app.request("/api/tasks?projectId=project-1");
			const data = (await res.json()) as any;
			expect(res.status).toBe(200);
			expect(data.tasks).toHaveLength(1);
			expect(data.tasks[0].projectId).toBe("project-1");
		});
	});

	describe("POST /api/tasks", () => {
		it("returns 401 when not authenticated", async () => {
			h.state.auth = null;
			const res = await app.request("/api/tasks", json({ title: "New Task" }));
			expect(res.status).toBe(401);
		});

		it("returns 400 for invalid task data", async () => {
			const res = await app.request("/api/tasks", json({ title: "" }));
			expect(res.status).toBe(400);
		});

		it("creates task with valid data", async () => {
			h.storage.createTask.mockResolvedValueOnce(undefined);
			const res = await app.request(
				"/api/tasks",
				json({
					title: "New Task",
					priority: "p2",
					completed: false,
					projectId: null,
				}),
			);
			const data = (await res.json()) as any;
			expect(res.status).toBe(201);
			expect(data.task).toBeDefined();
			expect(data.task.title).toBe("New Task");
		});
	});

	describe("PUT /api/tasks", () => {
		it("returns 401 when not authenticated", async () => {
			h.state.auth = null;
			const res = await app.request("/api/tasks", {
				...json({ id: "task-1", title: "Updated" }),
				method: "PUT",
			});
			expect(res.status).toBe(401);
		});

		it("returns 400 when id is missing", async () => {
			const res = await app.request("/api/tasks", {
				...json({ title: "Updated" }),
				method: "PUT",
			});
			expect(res.status).toBe(400);
		});

		it("updates task successfully", async () => {
			h.storage.updateTask.mockResolvedValueOnce(undefined);
			const res = await app.request("/api/tasks", {
				...json({ id: "task-1", title: "Updated Task" }),
				method: "PUT",
			});
			expect(res.status).toBe(200);
			expect(h.storage.updateTask).toHaveBeenCalled();
		});
	});

	describe("PATCH /api/tasks/:id", () => {
		it("archives a task: status archived is accepted and passed to storage", async () => {
			h.storage.updateTask.mockResolvedValueOnce(undefined);
			const res = await app.request("/api/tasks/task-1", {
				...json({ status: "archived" }),
				method: "PATCH",
			});
			expect(res.status).toBe(200);
			expect(h.storage.updateTask).toHaveBeenCalledWith(
				"task-1",
				expect.objectContaining({ status: "archived" }),
				"user-123",
				"user",
				"web",
			);
		});

		it("an archived task leaves the Cold listing: it is there before the PATCH and gone after", async () => {
			// A small in-memory store behind the mocked storage calls.
			let stored = [
				{ id: "task-1", status: "cold", projectId: null },
				{ id: "task-2", status: "cold", projectId: null },
			];
			const coldListing = async (_userId: string, filters: any) =>
				stored.filter((t) => (filters.status ?? []).includes(t.status));
			h.storage.searchTasks
				.mockImplementationOnce(coldListing)
				.mockImplementationOnce(coldListing);
			h.storage.updateTask.mockImplementationOnce(
				async (id: string, patch: { status: string }) => {
					stored = stored.map((t) =>
						t.id === id ? { ...t, status: patch.status } : t,
					);
				},
			);
			const cold = async () =>
				(
					(await (await app.request("/api/tasks?status=cold")).json()) as any
				).tasks.map((t: { id: string }) => t.id);

			expect(await cold()).toEqual(["task-1", "task-2"]);
			const res = await app.request("/api/tasks/task-1", {
				...json({ status: "archived" }),
				method: "PATCH",
			});

			expect(res.status).toBe(200);
			expect(await cold()).toEqual(["task-2"]);
		});

		it("still refuses a status that is not a task status", async () => {
			const res = await app.request("/api/tasks/task-1", {
				...json({ status: "paused" }),
				method: "PATCH",
			});
			expect(res.status).toBe(400);
			expect(h.storage.updateTask).not.toHaveBeenCalled();
		});
	});

	describe("DELETE /api/tasks/:id", () => {
		it("deletes a task", async () => {
			h.storage.deleteTask.mockResolvedValueOnce(undefined);
			const res = await app.request("/api/tasks/task-1", { method: "DELETE" });
			expect(res.status).toBe(200);
			expect(h.storage.deleteTask).toHaveBeenCalledWith(
				"task-1",
				"user-123",
				"user",
				"web",
			);
		});
	});
});

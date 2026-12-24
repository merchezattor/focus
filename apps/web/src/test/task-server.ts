import { vi } from "vitest";
import type { Project, Task } from "@/types";

/** A write the page has sent and the server has not answered yet. */
export interface PendingWrite {
	method: "PATCH" | "DELETE";
	taskId: string;
	body?: Record<string, unknown>;
	/** The server saves the change and answers ok. */
	succeed: () => void;
	/** The server refuses with a 500 and keeps its data. */
	fail: () => void;
}

/** A task-list read whose answer the test has not delivered yet. */
interface HeldRead {
	release: () => void;
}

const isActive = (t: Task) =>
	t.status !== "cold" && t.status !== "done" && t.status !== "archived";

const sameLocalDay = (a: Date, b: Date) =>
	a.toDateString() === b.toDateString();

/**
 * The HTTP boundary for the task tables: a server that holds the tasks and
 * projects, answers the reads the Backlog, Completed, Today and sidebar make,
 * and holds every write until the test answers it. That is what lets a test
 * look at the table "before the server replies".
 */
export function stubTaskServer({
	tasks: initialTasks,
	projects,
}: {
	tasks: Task[];
	projects: Project[];
}) {
	let tasks = initialTasks;
	const reads: string[] = [];
	const writes: PendingWrite[] = [];
	const open = new Set<PendingWrite>();
	const heldReads = new Set<HeldRead>();
	let holdingReads = false;

	const countsBody = () => {
		const now = new Date();
		return {
			counts: {
				backlogCount: tasks.filter((t) => t.status === "cold").length,
				todayCount: tasks.filter(
					(t) =>
						isActive(t) &&
						t.planDate &&
						sameLocalDay(new Date(t.planDate), now),
				).length,
				projectCounts: {},
			},
		};
	};

	const readTasks = (url: URL) => {
		const status = url.searchParams.get("status");
		return tasks.filter((t) => (status ? t.status === status : isActive(t)));
	};

	const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
		const url = new URL(input, "http://localhost");
		const method = init?.method ?? "GET";
		const ok = (body: unknown) => ({ ok: true, json: async () => body });

		if (method === "GET") {
			reads.push(`${url.pathname}${url.search}`);
			if (
				holdingReads &&
				(url.pathname === "/api/tasks" || url.pathname === "/api/tasks/search")
			) {
				// The answer is fixed now and delivered when the test says so, so it
				// can be older than the page by the time it lands.
				const body = ok({ tasks: readTasks(url) });
				return new Promise((resolve) => {
					const read: HeldRead = {
						release: () => {
							heldReads.delete(read);
							resolve(body);
						},
					};
					heldReads.add(read);
				});
			}
			if (url.pathname === "/api/tasks/counts") return ok(countsBody());
			if (url.pathname === "/api/tasks" || url.pathname === "/api/tasks/search")
				return ok({ tasks: readTasks(url) });
			if (url.pathname === "/api/projects/stats") return ok({ stats: [] });
			if (url.pathname === "/api/projects") {
				return ok({
					projects: url.searchParams.get("all")
						? projects
						: projects.filter((p) => p.status === "working"),
				});
			}
			throw new Error(`Unexpected GET ${input}`);
		}

		const taskId = url.pathname.replace("/api/tasks/", "");
		if (
			!url.pathname.startsWith("/api/tasks/") ||
			(method !== "PATCH" && method !== "DELETE")
		) {
			throw new Error(`Unexpected ${method} ${input}`);
		}
		const body = init?.body ? JSON.parse(String(init.body)) : undefined;

		return new Promise((resolve) => {
			const write: PendingWrite = {
				method,
				taskId,
				body,
				succeed: () => {
					open.delete(write);
					tasks =
						method === "DELETE"
							? tasks.filter((t) => t.id !== taskId)
							: tasks.map((t) =>
									t.id === taskId
										? { ...t, ...body, updatedAt: new Date() }
										: t,
								);
					resolve(ok({ task: { id: taskId, ...body } }));
				},
				fail: () => {
					open.delete(write);
					resolve({
						ok: false,
						status: 500,
						json: async () => ({ error: "Failed" }),
					});
				},
			};
			writes.push(write);
			open.add(write);
		});
	});
	vi.stubGlobal("fetch", fetchMock);

	return {
		/** Every GET the pages made, as path and query. */
		reads,
		/** Every write, in the order it was sent. */
		writes,
		/** The writes still waiting for an answer. */
		pending: () => [...open],
		/** From now on, task-list reads wait for `release()` before they answer. */
		holdTaskReads: () => {
			holdingReads = true;
		},
		heldReads: () => [...heldReads],
		/** What the server holds now. */
		tasks: () => tasks,
		/** A task made elsewhere (another device, MCP). */
		add: (task: Task) => {
			tasks = [...tasks, task];
		},
	};
}

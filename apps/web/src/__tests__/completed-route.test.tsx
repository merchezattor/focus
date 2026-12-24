import {
	QueryClient,
	QueryClientProvider,
	useQuery,
} from "@tanstack/react-query";
import type { ComponentType } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { projectStatsQuery, taskCountsQuery, tasksQuery } from "@/lib/queries";
import { Route as CompletedRoute } from "@/routes/_main/completed";
import { createProject, createTask } from "@/test/fixtures";
import { stubTaskServer } from "@/test/task-server";
import { render, screen, waitFor, within } from "@/test/test-utils";

const home = createProject({ id: "p1", name: "Home", status: "working" });
const old = createProject({ id: "p2", name: "Old house", status: "archived" });

const seed = () => [
	createTask({
		id: "d1",
		title: "Paint fence",
		status: "done",
		projectId: "p1",
	}),
	createTask({ id: "d2", title: "Sell sofa", status: "done", projectId: "p2" }),
	createTask({ id: "d3", title: "Pay taxes", status: "done", projectId: "p1" }),
];

const newClient = () =>
	new QueryClient({
		defaultOptions: {
			queries: { retry: false, staleTime: 10_000, refetchOnWindowFocus: false },
		},
	});

/** What the sidebar and the Today route read, to see them follow Completed. */
function Probes() {
	const counts = useQuery(taskCountsQuery());
	const active = useQuery(tasksQuery());
	useQuery(projectStatsQuery("actionable"));
	return (
		<div>
			<p>{`Backlog count: ${counts.data?.backlogCount}`}</p>
			<ul aria-label="Today list">
				{(active.data ?? []).map((t) => (
					<li key={t.id}>{`In Today: ${t.title}`}</li>
				))}
			</ul>
		</div>
	);
}

function renderCompleted(client = newClient()) {
	const Page = CompletedRoute.options.component as ComponentType;
	return {
		client,
		...render(
			<QueryClientProvider client={client}>
				<SidebarProvider>
					<Page />
					<Probes />
				</SidebarProvider>
			</QueryClientProvider>,
		),
	};
}

async function setup() {
	const server = stubTaskServer({ tasks: seed(), projects: [home, old] });
	const view = renderCompleted();
	await screen.findByText("Paint fence");
	return { server, ...view };
}

const rowOf = (title: string) =>
	screen.getByText(title).closest("tr") as HTMLElement;
const reopen = (
	user: ReturnType<typeof renderCompleted>["user"],
	title: string,
) => user.click(within(rowOf(title)).getByRole("button", { name: /Reopen/ }));
const doneReads = (server: { reads: string[] }) =>
	server.reads.filter((r) => r.startsWith("/api/tasks") && r.includes("done"));

let errorToast: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	errorToast = vi.spyOn(toast, "error").mockReturnValue("");
	vi.spyOn(toast, "success").mockReturnValue("");
});
afterEach(() => {
	vi.unstubAllGlobals();
});

describe("the Completed table", () => {
	it("removes a task from Completed as soon as Reopen is clicked, before the server replies", async () => {
		const { server, user } = await setup();

		await reopen(user, "Paint fence");

		expect(screen.queryByText("Paint fence")).not.toBeInTheDocument();
		expect(screen.getByText("Sell sofa")).toBeInTheDocument();
		expect(server.pending()).toHaveLength(1);
		expect(server.pending()[0]).toMatchObject({
			method: "PATCH",
			taskId: "d1",
			body: { status: "todo" },
		});
	});

	it("puts a reopened task back in its place, toasts 'Failed to reopen task' and leaves the other rows alone, when the server refuses", async () => {
		const { server, user } = await setup();
		await reopen(user, "Sell sofa");
		await reopen(user, "Pay taxes");
		expect(screen.queryByText("Sell sofa")).not.toBeInTheDocument();

		server.pending()[0].fail();

		await screen.findByText("Sell sofa");
		const order = screen
			.getAllByRole("row")
			.slice(1)
			.map((r) => r.querySelector("td")?.textContent);
		expect(order).toEqual(["Paint fence", "Sell sofa"]);
		expect(errorToast).toHaveBeenCalledWith("Failed to reopen task");
		// Pay taxes stays reopened: its own request is still waiting.
		expect(screen.queryByText("Pay taxes")).not.toBeInTheDocument();
		expect(server.pending()).toHaveLength(1);
	});

	it("shows the server's Completed list once Reopen is confirmed, and the same rows after navigating away and back", async () => {
		const { server, user, client, unmount } = await setup();
		await reopen(user, "Paint fence");
		server.add(
			createTask({ id: "d9", title: "Done elsewhere", status: "done" }),
		);

		server.pending()[0].succeed();

		expect(await screen.findByText("Done elsewhere")).toBeInTheDocument();
		expect(screen.queryByText("Paint fence")).not.toBeInTheDocument();
		unmount();
		renderCompleted(client);
		expect(await screen.findByText("Done elsewhere")).toBeInTheDocument();
		expect(screen.queryByText("Paint fence")).not.toBeInTheDocument();
	});

	it("shows the Today list and the sidebar counts without a reload once Reopen settles", async () => {
		const { server, user } = await setup();
		const today = screen.getByRole("list", { name: "Today list" });
		await waitFor(() => expect(server.reads).toContain("/api/tasks"));
		expect(
			within(today).queryByText("In Today: Paint fence"),
		).not.toBeInTheDocument();
		const countsReads = () =>
			server.reads.filter((r) => r === "/api/tasks/counts").length;
		const statsReads = () =>
			server.reads.filter((r) => r.startsWith("/api/projects/stats")).length;
		const [counts, stats] = [countsReads(), statsReads()];
		await reopen(user, "Paint fence");

		server.pending()[0].succeed();

		expect(
			await within(today).findByText("In Today: Paint fence"),
		).toBeInTheDocument();
		await waitFor(() => expect(countsReads()).toBe(counts + 1));
		expect(statsReads()).toBe(stats + 1);
	});

	it("keeps both tasks out of Completed when two Reopens overlap and the first reply comes last", async () => {
		const { server, user } = await setup();
		await reopen(user, "Paint fence");
		await reopen(user, "Pay taxes");
		const [first, second] = server.pending();
		const reads = doneReads(server).length;

		second.succeed();
		await waitFor(() => expect(server.pending()).toHaveLength(1));
		expect(doneReads(server)).toHaveLength(reads);
		expect(screen.queryByText("Paint fence")).not.toBeInTheDocument();

		first.succeed();

		await waitFor(() => expect(doneReads(server)).toHaveLength(reads + 1));
		expect(screen.queryByText("Paint fence")).not.toBeInTheDocument();
		expect(screen.queryByText("Pay taxes")).not.toBeInTheDocument();
		expect(screen.getByText("Sell sofa")).toBeInTheDocument();
	});

	it("still shows the project of a task in an Archived project after another task is reopened", async () => {
		const { server, user } = await setup();
		expect(
			within(rowOf("Sell sofa")).getByText("Old house"),
		).toBeInTheDocument();
		await reopen(user, "Paint fence");

		server.pending()[0].succeed();

		await waitFor(() => expect(doneReads(server).length).toBeGreaterThan(1));
		expect(
			within(rowOf("Sell sofa")).getByText("Old house"),
		).toBeInTheDocument();
	});
});

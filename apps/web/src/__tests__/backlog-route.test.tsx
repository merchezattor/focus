import { vi } from "vitest";

// "For Today" plans a task for the device's local date: 21 Dec 2026, 09:00.
vi.hoisted(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2026, 11, 21, 9, 0, 0));
});

import {
	QueryClient,
	QueryClientProvider,
	useQuery,
} from "@tanstack/react-query";
import type { ComponentType } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { projectStatsQuery, taskCountsQuery, tasksQuery } from "@/lib/queries";
import { Route as BacklogRoute } from "@/routes/_main/backlog";
import { createProject, createTask } from "@/test/fixtures";
import { stubTaskServer } from "@/test/task-server";
import { act, render, screen, waitFor, within } from "@/test/test-utils";

const project = createProject({ id: "p1", name: "Home", status: "working" });

const seed = () => [
	createTask({
		id: "t1",
		title: "Write report",
		status: "cold",
		projectId: "p1",
	}),
	createTask({
		id: "t2",
		title: "Call dentist",
		status: "cold",
		projectId: "p1",
	}),
	createTask({ id: "t3", title: "Fix bike", status: "cold", projectId: "p1" }),
];

/** The query client as the app configures it. */
const newClient = () =>
	new QueryClient({
		defaultOptions: {
			queries: { retry: false, staleTime: 10_000, refetchOnWindowFocus: false },
		},
	});

/** What the sidebar and the Today route read, to see them follow the Backlog. */
function Probes() {
	const counts = useQuery(taskCountsQuery());
	const active = useQuery(tasksQuery());
	useQuery(projectStatsQuery("actionable"));
	return (
		<div>
			<p>{`Backlog count: ${counts.data?.backlogCount}`}</p>
			<ul aria-label="Today list">
				{(active.data ?? []).map((t) => (
					<li key={t.id}>{t.title}</li>
				))}
			</ul>
		</div>
	);
}

function renderBacklog(client = newClient()) {
	const Page = BacklogRoute.options.component as ComponentType;
	const tree = (
		<QueryClientProvider client={client}>
			<SidebarProvider>
				<Page />
				<Probes />
			</SidebarProvider>
		</QueryClientProvider>
	);
	return { client, ...render(tree), tree };
}

async function setup() {
	const server = stubTaskServer({ tasks: seed(), projects: [project] });
	const view = renderBacklog();
	await screen.findByText("Write report");
	return { server, ...view };
}

type User = ReturnType<typeof renderBacklog>["user"];

/** The title button of a table row; the Today probe lists titles too. */
const row = (title: string) =>
	screen.queryByText(title, { selector: "button" });

async function choose(user: User, title: string, item: string) {
	await user.click(
		screen.getByRole("button", { name: `Actions for ${title}` }),
	);
	await user.click(await screen.findByRole("menuitem", { name: item }));
}

/** Open the Edit dialog the way the user does: click the title. */
async function openEdit(user: User, title: string) {
	await user.click(screen.getByRole("button", { name: title }));
	return screen.findByRole("dialog");
}

const backlogReads = (server: { reads: string[] }) =>
	server.reads.filter((r) => r === "/api/tasks?status=cold");

let errorToast: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	errorToast = vi.spyOn(toast, "error").mockReturnValue("");
});
afterEach(() => {
	vi.unstubAllGlobals();
});

describe("the Backlog table, before the server replies", () => {
	it("removes a task from the Backlog as soon as To work is chosen, before the server replies", async () => {
		const { server, user } = await setup();

		await choose(user, "Write report", "To work");

		expect(row("Write report")).not.toBeInTheDocument();
		expect(row("Call dentist")).toBeInTheDocument();
		expect(server.pending()).toHaveLength(1);
		expect(server.pending()[0]).toMatchObject({
			method: "PATCH",
			taskId: "t1",
			body: { status: "todo" },
		});
	});

	it("removes a task from the Backlog as soon as Archive is chosen, before the server replies", async () => {
		const { server, user } = await setup();

		await choose(user, "Call dentist", "Archive");

		expect(row("Call dentist")).not.toBeInTheDocument();
		expect(row("Write report")).toBeInTheDocument();
		expect(server.pending()[0]).toMatchObject({
			taskId: "t2",
			body: { status: "archived" },
		});
	});

	it("gives a task today's plan date as soon as For Today is chosen, before the server replies", async () => {
		const { server, user } = await setup();

		await choose(user, "Write report", "For Today");

		expect(row("Write report")).toBeInTheDocument();
		expect(server.pending()).toHaveLength(1);
		const dialog = await openEdit(user, "Write report");
		expect(within(dialog).getByText("December 21st, 2026")).toBeInTheDocument();
	});

	it("shows an edited title in the Backlog as soon as Edit saves it, before the server replies", async () => {
		const { server, user } = await setup();
		const dialog = await openEdit(user, "Write report");

		const title = within(dialog).getByDisplayValue("Write report");
		await user.clear(title);
		await user.type(title, "Write the report");
		await user.tab();

		expect(screen.getByText("Write the report")).toBeInTheDocument();
		expect(server.pending()[0]).toMatchObject({
			taskId: "t1",
			body: { title: "Write the report" },
		});
	});

	it("removes a task from the Backlog as soon as Edit changes its status away from Cold", async () => {
		const { server, user } = await setup();
		const dialog = await openEdit(user, "Write report");

		await user.click(within(dialog).getByRole("combobox", { name: "Status" }));
		await user.click(await screen.findByRole("option", { name: "Todo" }));

		expect(row("Write report")).not.toBeInTheDocument();
		expect(row("Call dentist")).toBeInTheDocument();
		expect(server.pending()[0]).toMatchObject({
			taskId: "t1",
			body: { status: "todo" },
		});
	});
});

describe("Delete in the Backlog table", () => {
	it("asks for confirmation before Delete and changes nothing when the user cancels", async () => {
		const { server, user } = await setup();

		await choose(user, "Write report", "Delete");
		expect(await screen.findByText("Delete Task")).toBeInTheDocument();
		expect(server.writes).toHaveLength(0);
		await user.click(screen.getByRole("button", { name: "Cancel" }));

		expect(row("Write report")).toBeInTheDocument();
		expect(server.writes).toHaveLength(0);
	});

	it("removes a task from the Backlog as soon as the user confirms Delete, before the server replies", async () => {
		const { server, user } = await setup();

		await choose(user, "Write report", "Delete");
		await user.click(screen.getByRole("button", { name: "Delete" }));

		expect(row("Write report")).not.toBeInTheDocument();
		expect(screen.queryByText("Delete Task")).not.toBeInTheDocument();
		expect(server.pending()[0]).toMatchObject({
			method: "DELETE",
			taskId: "t1",
		});
	});
});

describe("a Backlog change the server refuses", () => {
	it("puts an archived task back in its place with its values, toasts 'Failed to archive task' and leaves the other rows alone", async () => {
		const { server, user } = await setup();
		await choose(user, "Call dentist", "Archive");
		await choose(user, "Fix bike", "For Today");
		expect(row("Call dentist")).not.toBeInTheDocument();

		server.pending()[0].fail();

		await screen.findByText("Call dentist");
		const titles = screen
			.getAllByRole("button", {
				name: /^(Write report|Call dentist|Fix bike)$/,
			})
			.map((b) => b.textContent);
		expect(titles).toEqual(["Write report", "Call dentist", "Fix bike"]);
		expect(errorToast).toHaveBeenCalledWith("Failed to archive task");
		// The For Today on another row was not touched.
		expect(server.pending()).toHaveLength(1);
		expect(server.pending()[0].body).toHaveProperty("planDate");
	});

	it("puts a task back and toasts 'Failed to move task to work' when To work fails", async () => {
		const { server, user } = await setup();
		await choose(user, "Write report", "To work");

		server.pending()[0].fail();

		await screen.findByText("Write report");
		expect(errorToast).toHaveBeenCalledWith("Failed to move task to work");
	});

	it("takes the plan date back and toasts 'Failed to plan task for today' when For Today fails", async () => {
		const { server, user } = await setup();
		await choose(user, "Write report", "For Today");

		server.pending()[0].fail();

		await waitFor(() =>
			expect(errorToast).toHaveBeenCalledWith("Failed to plan task for today"),
		);
		const dialog = await openEdit(user, "Write report");
		expect(within(dialog).getByText("No plan date")).toBeInTheDocument();
	});

	it("puts a deleted task back and toasts 'Failed to delete task' when Delete fails", async () => {
		const { server, user } = await setup();
		await choose(user, "Write report", "Delete");
		await user.click(screen.getByRole("button", { name: "Delete" }));
		expect(row("Write report")).not.toBeInTheDocument();

		server.pending()[0].fail();

		await screen.findByText("Write report");
		expect(errorToast).toHaveBeenCalledWith("Failed to delete task");
	});

	it("puts the old title back and toasts 'Failed to save task' when Edit fails", async () => {
		const { server, user } = await setup();
		const dialog = await openEdit(user, "Write report");
		const title = within(dialog).getByDisplayValue("Write report");
		await user.clear(title);
		await user.type(title, "Write the report");
		await user.tab();
		expect(screen.getByText("Write the report")).toBeInTheDocument();

		server.pending()[0].fail();

		await waitFor(() =>
			expect(screen.queryByText("Write the report")).not.toBeInTheDocument(),
		);
		expect(screen.getByText("Write report")).toBeInTheDocument();
		expect(errorToast).toHaveBeenCalledWith("Failed to save task");
	});

	it("does not put a task into the Backlog when a later Edit of it fails after Status Todo took it out", async () => {
		const { server, user, client } = await setup();
		const dialog = await openEdit(user, "Write report");
		await user.click(within(dialog).getByRole("combobox", { name: "Status" }));
		await user.click(await screen.findByRole("option", { name: "Todo" }));
		server.pending()[0].succeed();
		await waitFor(() => expect(client.isFetching()).toBe(0));
		expect(row("Write report")).not.toBeInTheDocument();
		// The dialog is still open on the task, now Todo.
		const title = within(dialog).getByDisplayValue("Write report");
		await user.clear(title);
		await user.type(title, "Write the report");
		await user.tab();
		// The refetch after the failure would hide a wrong rollback, so it waits:
		// the table shows the rollback itself.
		server.holdTaskReads();

		server.pending()[0].fail();

		await waitFor(() =>
			expect(errorToast).toHaveBeenCalledWith("Failed to save task"),
		);
		await waitFor(() => expect(server.heldReads()).not.toHaveLength(0));
		expect(row("Write report")).not.toBeInTheDocument();
		expect(row("Write the report")).not.toBeInTheDocument();
		expect(row("Call dentist")).toBeInTheDocument();
		expect(row("Fix bike")).toBeInTheDocument();
		for (const read of server.heldReads()) read.release();
	});
});

describe("the Backlog matches the server once a change is confirmed", () => {
	it("shows the server's Backlog once a change is confirmed, without a reload", async () => {
		const { server, user } = await setup();
		await choose(user, "Write report", "Archive");
		server.add(
			createTask({ id: "t9", title: "Added elsewhere", status: "cold" }),
		);

		server.pending()[0].succeed();

		expect(await screen.findByText("Added elsewhere")).toBeInTheDocument();
		expect(row("Write report")).not.toBeInTheDocument();
	});

	it("shows the same rows after navigating away and back", async () => {
		const { server, user, client, unmount } = await setup();
		await choose(user, "Write report", "Archive");
		server.pending()[0].succeed();
		await waitFor(() => expect(backlogReads(server)).toHaveLength(2));

		unmount();
		renderBacklog(client);

		expect(await screen.findByText("Call dentist")).toBeInTheDocument();
		expect(row("Write report")).not.toBeInTheDocument();
	});

	it("shows the rows the Backlog query holds after it refetches", async () => {
		const { client } = await setup();

		act(() => {
			client.setQueryData(tasksQuery("cold").queryKey, [
				createTask({ id: "t7", title: "Arrived by refetch", status: "cold" }),
			]);
		});

		expect(await screen.findByText("Arrived by refetch")).toBeInTheDocument();
		expect(row("Write report")).not.toBeInTheDocument();
	});
});

describe("the other places that show these tasks", () => {
	it("updates the sidebar's Backlog count without a reload once To work is confirmed", async () => {
		const { server, user } = await setup();
		await screen.findByText("Backlog count: 3");
		await choose(user, "Write report", "To work");

		server.pending()[0].succeed();

		expect(await screen.findByText("Backlog count: 2")).toBeInTheDocument();
	});

	it("refreshes Today's task list and the project stats once a change settles, so the task moved to work shows", async () => {
		const { server, user } = await setup();
		const today = screen.getByRole("list", { name: "Today list" });
		await waitFor(() => expect(server.reads).toContain("/api/tasks"));
		expect(within(today).queryByText("Write report")).not.toBeInTheDocument();
		const statsReads = () =>
			server.reads.filter((r) => r.startsWith("/api/projects/stats")).length;
		const before = statsReads();
		await choose(user, "Write report", "To work");

		server.pending()[0].succeed();

		expect(await within(today).findByText("Write report")).toBeInTheDocument();
		await waitFor(() => expect(statsReads()).toBe(before + 1));
	});
});

describe("two quick actions in the Backlog table", () => {
	it("keeps both changes when Archive on one task and Delete on another overlap and the first reply comes last", async () => {
		const { server, user } = await setup();
		await choose(user, "Write report", "Archive");
		await choose(user, "Call dentist", "Delete");
		await user.click(screen.getByRole("button", { name: "Delete" }));
		const [archive, del] = server.pending();
		const reads = backlogReads(server).length;

		del.succeed();
		await waitFor(() => expect(server.pending()).toHaveLength(1));
		// The Archive is still unsaved on the server: a refetch now would bring
		// its row back, so none is sent.
		expect(backlogReads(server)).toHaveLength(reads);
		expect(row("Write report")).not.toBeInTheDocument();
		expect(row("Call dentist")).not.toBeInTheDocument();

		archive.succeed();

		await waitFor(() => expect(backlogReads(server)).toHaveLength(reads + 1));
		expect(row("Write report")).not.toBeInTheDocument();
		expect(row("Call dentist")).not.toBeInTheDocument();
		expect(row("Fix bike")).toBeInTheDocument();
	});

	it("keeps a later Delete when an earlier Archive fails", async () => {
		const { server, user } = await setup();
		await choose(user, "Write report", "Archive");
		await choose(user, "Call dentist", "Delete");
		await user.click(screen.getByRole("button", { name: "Delete" }));
		const [archive, del] = server.pending();

		del.succeed();
		archive.fail();

		expect(await screen.findByText("Write report")).toBeInTheDocument();
		expect(row("Call dentist")).not.toBeInTheDocument();
		expect(errorToast).toHaveBeenCalledWith("Failed to archive task");
	});

	it("drops a Backlog refetch in flight when a change starts, so its old rows don't come back", async () => {
		const { server, user, client } = await setup();
		await choose(user, "Write report", "Archive");
		server.holdTaskReads();
		server.pending()[0].succeed();
		// The refetch is on its way, with the rows as the server has them now:
		// Call dentist is still in them.
		await waitFor(() => expect(server.heldReads()).not.toHaveLength(0));

		await choose(user, "Call dentist", "Archive");
		for (const read of server.heldReads()) read.release();

		// Wait until nothing is fetching, so a late answer would have landed.
		await waitFor(() => expect(client.isFetching()).toBe(0));
		expect(row("Call dentist")).not.toBeInTheDocument();
	});
});

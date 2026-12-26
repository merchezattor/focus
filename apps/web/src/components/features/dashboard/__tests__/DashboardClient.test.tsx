import { addDays, format } from "date-fns";
import { useSearchParams } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { toLocalDateString } from "@/lib/local-date";
import {
	createHabit,
	createHabitStreak,
	createProject,
	createTask,
} from "@/test/fixtures";
import { render, screen, waitFor, within } from "@/test/test-utils";
import type { Vacation } from "@/types";
import { DashboardClient } from "../DashboardClient";

const habits = [
	createHabit({ id: "h1", title: "Meditate", emoji: "🧘", orderNum: 0 }),
	createHabit({
		id: "h2",
		title: "Read",
		emoji: "📚",
		orderNum: 1,
		status: "frozen",
	}),
];
const habitStreaks = { h1: createHabitStreak({ streak: 12 }) };

const project = createProject({ id: "p1", name: "Focus" });
const task = createTask({ id: "t1", title: "Write the plan", projectId: "p1" });

// One next task in each of the three groups of the Today task card.
const roadmapProject = createProject({
	id: "p-road",
	name: "Roadmap project",
	viewType: "roadmap",
});
const boardProject = createProject({
	id: "p-board",
	name: "Board project",
	viewType: "board",
});
const roadmapSection = createTask({
	id: "t-section",
	title: "Phase one",
	projectId: "p-road",
});
const roadmapStep = createTask({
	id: "t-step",
	title: "Step one",
	projectId: "p-road",
	parentId: "t-section",
});
const boardTask = createTask({
	id: "t-board",
	title: "Card one",
	projectId: "p-board",
});

function dashboard(
	props: Partial<React.ComponentProps<typeof DashboardClient>> = {},
) {
	return (
		<SidebarProvider>
			<DashboardClient
				initialTasks={[task]}
				initialProjects={[project]}
				initialProjectStats={[]}
				initialMilestones={[]}
				habits={habits}
				habitStreaks={habitStreaks}
				goals={[]}
				title="Today"
				filterType="today"
				{...props}
			/>
		</SidebarProvider>
	);
}

const renderDashboard = (
	props: Partial<React.ComponentProps<typeof DashboardClient>> = {},
) => render(dashboard(props));

const follows = (a: Node, b: Node) =>
	Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("DashboardClient (Today)", () => {
	beforeEach(() => {
		vi.unstubAllGlobals();
		vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams());
	});

	it("shows no chip row of Habits above the Today task card", () => {
		renderDashboard();
		expect(screen.queryByTestId("habit-chips")).not.toBeInTheDocument();
		// Nothing but the Habits group names a Habit, and it is inside the card.
		const card = screen.getByTestId("today-task-list");
		expect(within(card).getByText("Meditate")).toBeInTheDocument();
		expect(screen.getAllByText("Meditate")).toHaveLength(1);
		expect(
			screen.queryByRole("group", { name: "Habits" }),
		).not.toBeInTheDocument();
	});

	it("shows the Habits group first in the Today task card, above Roadmaps, Kanban and List", () => {
		renderDashboard({
			initialProjects: [roadmapProject, boardProject, project],
			initialTasks: [roadmapSection, roadmapStep, boardTask, task],
		});
		const card = screen.getByTestId("today-task-list");
		const habitsGroup = within(card).getByTestId("today-habits-group");
		const headings = within(card)
			.getAllByRole("heading", { level: 2 })
			.map((h) => h.textContent);
		expect(headings).toEqual(["Habits 0/1", "Roadmaps", "Kanban", "List"]);
		for (const name of ["Roadmaps", "Kanban", "List"]) {
			expect(
				follows(habitsGroup, within(card).getByRole("heading", { name })),
			).toBe(true);
		}
	});

	it("shows only the Working Habits in the group, never the Frozen ones", () => {
		renderDashboard();
		const group = screen.getByTestId("today-habits-group");
		expect(group).toHaveTextContent("Meditate");
		expect(group).not.toHaveTextContent("Read");
	});

	it("lists the Habits in their saved order, not by title or creation", () => {
		// Saved order: Zen, Art, Meditate. Neither alphabetical nor oldest first.
		const saved = [
			createHabit({
				id: "z",
				title: "Zen",
				emoji: "🪷",
				orderNum: 0,
				createdAt: new Date(2026, 11, 3),
			}),
			createHabit({
				id: "a",
				title: "Art",
				emoji: "🎨",
				orderNum: 1,
				createdAt: new Date(2026, 11, 2),
			}),
			createHabit({
				id: "m",
				title: "Meditate",
				emoji: "🧘",
				orderNum: 2,
				createdAt: new Date(2026, 11, 1),
			}),
		];
		renderDashboard({ habits: saved, habitStreaks: {} });
		const group = screen.getByTestId("today-habits-group");
		expect(
			within(group)
				.getAllByTestId("habit-title")
				.map((t) => t.textContent),
		).toEqual(["Zen", "Art", "Meditate"]);
	});

	it("puts the Habits group below the widget cards", () => {
		renderDashboard();
		const widgets = screen.getByText("Placeholder 2");
		expect(follows(widgets, screen.getByTestId("today-habits-group"))).toBe(
			true,
		);
	});

	it("has no Habits group without habits data", () => {
		renderDashboard({ habits: undefined, habitStreaks: undefined });
		expect(screen.queryByTestId("today-habits-group")).not.toBeInTheDocument();
	});

	it("has no Habits group until the streaks have loaded", () => {
		// Habits are known but the streaks query has not returned: showing the
		// rows now would show wrong zeros and toggle from the wrong state.
		renderDashboard({ habitStreaks: undefined });
		expect(screen.queryByTestId("today-habits-group")).not.toBeInTheDocument();
	});

	it("shows the Habits group and checks in while the Goals are loading or failed, but opens Edit Habit only once they have loaded", async () => {
		// Edit Habit opened before the Goals load would show an empty Goal select
		// for a Habit that has a Goal; a failed Goals query must not hide Check-in.
		const fetchMock = vi.fn().mockResolvedValue({ ok: true });
		vi.stubGlobal("fetch", fetchMock);
		const { user, rerender } = renderDashboard({ goals: undefined });

		expect(screen.getByTestId("today-habits-group")).toHaveTextContent(
			"Habits 0/1",
		);
		// Not clickable while Edit Habit is unavailable, so it must not look so.
		expect(screen.getByTestId("habit-row")).not.toHaveClass("cursor-pointer");
		expect(screen.getByTestId("habit-row")).not.toHaveClass(
			"hover:bg-accent/50",
		);
		await user.click(screen.getByText("Meditate"));
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		await user.click(
			screen.getByRole("checkbox", { name: "Check in Meditate today" }),
		);
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		expect(fetchMock.mock.calls[0][0]).toBe("/api/habits/check-ins");

		rerender(dashboard({ goals: [] }));
		expect(screen.getByTestId("habit-row")).toHaveClass(
			"cursor-pointer",
			"hover:bg-accent/50",
		);
		await user.click(screen.getByText("Meditate"));
		expect(await screen.findByRole("dialog")).toBeInTheDocument();
	});

	it("has no Habits group until the habits have loaded", () => {
		renderDashboard({ habits: undefined });
		expect(screen.queryByTestId("today-habits-group")).not.toBeInTheDocument();
	});

	it("has no Habits group when no Habit is Working", () => {
		renderDashboard({ habits: [habits[1]] });
		expect(screen.queryByTestId("today-habits-group")).not.toBeInTheDocument();
		expect(screen.queryByText(/^Habits/)).not.toBeInTheDocument();
		// The task card is unchanged.
		expect(screen.getByText("Write the plan")).toBeInTheDocument();
	});

	it("shows the Habits group and 'No upcoming tasks yet.' when there are Working Habits but no next tasks", () => {
		renderDashboard({ initialTasks: [], initialProjects: [] });
		const card = screen.getByTestId("today-task-list");
		const group = within(card).getByTestId("today-habits-group");
		const empty = within(card).getByText("No upcoming tasks yet.");
		expect(follows(group, empty)).toBe(true);
	});

	it("says 'No upcoming tasks yet.' and shows no Habits group with neither Habits nor tasks", () => {
		renderDashboard({
			initialTasks: [],
			initialProjects: [],
			habits: [],
			habitStreaks: {},
		});
		expect(screen.getByText("No upcoming tasks yet.")).toBeInTheDocument();
		expect(screen.queryByTestId("today-habits-group")).not.toBeInTheDocument();
	});

	describe("during a Vacation", () => {
		// Built from the device clock, which the test does not freeze.
		const around = (): Vacation[] => [
			{
				id: "v1",
				title: null,
				startDate: toLocalDateString(addDays(new Date(), -2)),
				endDate: toLocalDateString(addDays(new Date(), 3)),
			},
		];

		it("shows the Vacation chip in the Habits group header while today is inside a Vacation", () => {
			renderDashboard({ vacations: around() });
			const group = screen.getByTestId("today-habits-group");
			expect(within(group).getByTestId("vacation-chip")).toHaveTextContent(
				`🏖️ Vacation until ${format(addDays(new Date(), 3), "MMM d")}`,
			);
			// The Habit row is unchanged.
			expect(within(group).getByText("Meditate")).toBeInTheDocument();
		});

		it("shows no chip when no Vacation covers today", () => {
			renderDashboard({
				vacations: [
					{
						id: "v2",
						title: null,
						startDate: toLocalDateString(addDays(new Date(), 2)),
						endDate: toLocalDateString(addDays(new Date(), 5)),
					},
				],
			});
			expect(screen.getByTestId("today-habits-group")).toBeInTheDocument();
			expect(screen.queryByTestId("vacation-chip")).not.toBeInTheDocument();
		});

		it("has no Habits group and no chip when no Habit is Working, and nothing errors", () => {
			renderDashboard({ habits: [habits[1]], vacations: around() });
			expect(
				screen.queryByTestId("today-habits-group"),
			).not.toBeInTheDocument();
			expect(screen.queryByTestId("vacation-chip")).not.toBeInTheDocument();
			expect(screen.getByText("Write the plan")).toBeInTheDocument();
		});
	});

	it("has no Habits group on a project view", () => {
		vi.mocked(useSearchParams).mockReturnValue(
			new URLSearchParams("project=p1"),
		);
		renderDashboard({ filterType: "all", title: undefined });
		expect(screen.queryByTestId("today-habits-group")).not.toBeInTheDocument();
	});
});

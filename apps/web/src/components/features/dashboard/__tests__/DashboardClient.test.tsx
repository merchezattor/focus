import { useSearchParams } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import {
	createHabit,
	createHabitStreak,
	createProject,
	createTask,
} from "@/test/fixtures";
import { render, screen } from "@/test/test-utils";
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

function renderDashboard(
	props: Partial<React.ComponentProps<typeof DashboardClient>> = {},
) {
	return render(
		<SidebarProvider>
			<DashboardClient
				initialTasks={[task]}
				initialProjects={[project]}
				initialProjectStats={[]}
				initialMilestones={[]}
				habits={habits}
				habitStreaks={habitStreaks}
				title="Today"
				filterType="today"
				{...props}
			/>
		</SidebarProvider>,
	);
}

describe("DashboardClient (Today)", () => {
	beforeEach(() => {
		vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams());
	});

	it("shows the Working Habit chips above the task list", () => {
		renderDashboard();
		const chips = screen.getByTestId("habit-chips");
		expect(chips).toHaveTextContent("🧘 Meditate · 12");
		expect(chips).not.toHaveTextContent("Read");

		const taskList = screen.getByTestId("today-task-list");
		expect(
			chips.compareDocumentPosition(taskList) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("puts the chip row directly before the task list, after the widget cards", () => {
		renderDashboard();
		const chips = screen.getByTestId("habit-chips");
		const widgets = screen.getByText("Placeholder 2");
		expect(
			widgets.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("has no chip row without habits data", () => {
		renderDashboard({ habits: undefined, habitStreaks: undefined });
		expect(screen.queryByTestId("habit-chips")).not.toBeInTheDocument();
	});

	it("has no chip row until the streaks have loaded", () => {
		// Habits are known but the streaks query has not returned: showing the
		// chips now would show wrong zeros and toggle from the wrong state.
		renderDashboard({ habitStreaks: undefined });
		expect(screen.queryByTestId("habit-chips")).not.toBeInTheDocument();
	});

	it("has no chip row until the habits have loaded", () => {
		renderDashboard({ habits: undefined });
		expect(screen.queryByTestId("habit-chips")).not.toBeInTheDocument();
	});

	it("has no chip row when no Habit is Working", () => {
		renderDashboard({ habits: [habits[1]] });
		expect(screen.queryByTestId("habit-chips")).not.toBeInTheDocument();
	});

	it("has no chip row on a project view", () => {
		vi.mocked(useSearchParams).mockReturnValue(
			new URLSearchParams("project=p1"),
		);
		renderDashboard({ filterType: "all", title: undefined });
		expect(screen.queryByTestId("habit-chips")).not.toBeInTheDocument();
	});
});

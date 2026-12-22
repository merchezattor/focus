import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { DashboardClient } from "@/components/features/dashboard/DashboardClient";
import { toLocalDateString } from "@/lib/local-date";
import {
	goalsQuery,
	habitStreaksQuery,
	habitsQuery,
	milestonesQuery,
	projectStatsQuery,
	projectsQuery,
	tasksQuery,
} from "@/lib/queries";

export const Route = createFileRoute("/_main/")({
	component: Dashboard,
});

function Dashboard() {
	const tasks = useQuery(tasksQuery());
	const projects = useQuery(projectsQuery(false));
	const stats = useQuery(projectStatsQuery("actionable"));
	const milestones = useQuery(milestonesQuery());
	// The Habits group doesn't hold up the page; it appears once the Habits, their
	// Streaks and the Goals (for Edit Habit's Goal select) have all loaded.
	const habits = useQuery(habitsQuery());
	const habitStreaks = useQuery(habitStreaksQuery(toLocalDateString()));
	// Only for the Goal select of Edit Habit, opened from a Habit row.
	const goals = useQuery(goalsQuery());

	if (!tasks.data || !projects.data || !stats.data || !milestones.data) {
		return <div className="flex-1 p-6">Loading today's tasks...</div>;
	}

	return (
		<DashboardClient
			initialTasks={tasks.data}
			initialProjects={projects.data}
			initialProjectStats={stats.data}
			initialMilestones={milestones.data}
			habits={habits.data}
			habitStreaks={habitStreaks.data}
			goals={goals.data}
			title="Today"
			filterType="today"
		/>
	);
}

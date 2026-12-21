import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { DashboardClient } from "@/components/features/dashboard/DashboardClient";
import { toLocalDateString } from "@/lib/local-date";
import {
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
	// The habit chips don't hold up the page; they appear once both have loaded.
	const habits = useQuery(habitsQuery());
	const habitStreaks = useQuery(habitStreaksQuery(toLocalDateString()));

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
			title="Today"
			filterType="today"
		/>
	);
}

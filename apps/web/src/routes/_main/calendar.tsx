import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { UpcomingClient } from "@/components/features/upcoming/upcoming-client";
import { SiteHeader } from "@/components/layout/site-header";
import {
	habitsQuery,
	milestonesQuery,
	projectsQuery,
	tasksQuery,
	vacationsQuery,
} from "@/lib/queries";

export const Route = createFileRoute("/_main/calendar")({
	component: CalendarPage,
});

function CalendarPage() {
	const tasks = useQuery(tasksQuery());
	const projects = useQuery(projectsQuery(false));
	const milestones = useQuery(milestonesQuery());
	// Not waited for: a failed Habits read must not hide the calendar.
	const habits = useQuery(habitsQuery());
	// Read-only, and not waited for either: it only adds the 🏖️ markers.
	const vacations = useQuery(vacationsQuery());

	return (
		<>
			<SiteHeader pageTitle="Calendar" />
			<div className="flex flex-1 flex-col p-4 md:p-6">
				{!tasks.data || !projects.data || !milestones.data ? (
					<div className="p-2">Loading...</div>
				) : (
					<UpcomingClient
						tasks={tasks.data}
						projects={projects.data}
						milestones={milestones.data}
						habits={habits.data ?? []}
						vacations={vacations.data ?? []}
					/>
				)}
			</div>
		</>
	);
}

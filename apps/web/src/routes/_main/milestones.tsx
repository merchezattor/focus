import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { MilestonesPageClient } from "@/components/features/milestones/MilestonesPageClient";
import { goalsQuery, milestonesQuery, projectsQuery } from "@/lib/queries";

export const Route = createFileRoute("/_main/milestones")({
	component: Milestones,
});

function Milestones() {
	const milestones = useQuery(milestonesQuery());
	// The same queries _main loads, so they are shared, not fetched again.
	const goals = useQuery(goalsQuery());
	const projects = useQuery(projectsQuery(true));
	if (!milestones.data) {
		return <div className="flex-1 p-6">Loading milestones...</div>;
	}
	return (
		<MilestonesPageClient
			initialMilestones={milestones.data}
			goals={goals.data ?? []}
			projects={projects.data ?? []}
		/>
	);
}

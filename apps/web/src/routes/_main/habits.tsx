import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { HabitsPageClient } from "@/components/features/habits/HabitsPageClient";
import { goalsQuery, habitsQuery } from "@/lib/queries";

export const Route = createFileRoute("/_main/habits")({
	component: Habits,
});

function Habits() {
	const habits = useQuery(habitsQuery());
	const goals = useQuery(goalsQuery());
	if (!habits.data) {
		return <div className="flex-1 p-6">Loading habits...</div>;
	}
	return <HabitsPageClient habits={habits.data} goals={goals.data ?? []} />;
}

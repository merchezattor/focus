import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { HabitsPageClient } from "@/components/features/habits/HabitsPageClient";
import { toLocalDateString } from "@/lib/local-date";
import { goalsQuery, habitStreaksQuery, habitsQuery } from "@/lib/queries";

export const Route = createFileRoute("/_main/habits")({
	component: Habits,
});

function Habits() {
	const habits = useQuery(habitsQuery());
	const streaks = useQuery(habitStreaksQuery(toLocalDateString()));
	const goals = useQuery(goalsQuery());
	if (!habits.data || !streaks.data) {
		return <div className="flex-1 p-6">Loading habits...</div>;
	}
	return (
		<HabitsPageClient
			habits={habits.data}
			streaks={streaks.data}
			goals={goals.data ?? []}
		/>
	);
}

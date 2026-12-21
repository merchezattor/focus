import type { Habit } from "@/types";

/**
 * Save the Habit order: every Habit id of the user, first to last. Rejects
 * when the server refuses, for instance because a Habit was added on another
 * device since this page loaded.
 */
export async function sendHabitOrder(ids: string[]): Promise<void> {
	const res = await fetch("/api/habits/order", {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ ids }),
	});
	if (!res.ok) throw new Error("Habit order request failed");
}

/**
 * The full Habit order after the user dragged within the Habits they can see.
 * A status filter hides some Habits, so the dragged ones take the slots the
 * shown Habits held in `all`, and every hidden Habit stays where it was.
 */
export function mergeVisibleOrder(
	all: Habit[],
	reorderedVisible: Habit[],
): Habit[] {
	const shown = new Set(reorderedVisible.map((h) => h.id));
	let next = 0;
	return all.map((h) => (shown.has(h.id) ? reorderedVisible[next++] : h));
}

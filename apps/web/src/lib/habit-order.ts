import type { Habit } from "@/types";

/**
 * The server's answer to a save whose ids are not the user's Habits any more:
 * a Habit was added or deleted on another device since this page loaded.
 */
export class HabitOrderOutOfDateError extends Error {
	constructor() {
		super("Habit order is out of date");
		this.name = "HabitOrderOutOfDateError";
	}
}

/**
 * Save the Habit order: every Habit id of the user, first to last. Rejects
 * when the server refuses, with `HabitOrderOutOfDateError` for a 409.
 */
export async function sendHabitOrder(ids: string[]): Promise<void> {
	const res = await fetch("/api/habits/order", {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ ids }),
	});
	if (res.status === 409) throw new HabitOrderOutOfDateError();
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

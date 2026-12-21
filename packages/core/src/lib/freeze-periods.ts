import type { HabitStatus } from "../types/habit";

export type FreezeTransition = "start" | "end" | "none";

/**
 * What a status change does to a Habit's Freeze periods (ADR 0006).
 * The invariant: an open Freeze period exists exactly when the status is Frozen.
 */
export function freezeTransition(
	previous: HabitStatus,
	next: HabitStatus | undefined,
): FreezeTransition {
	if (next === undefined || next === previous) return "none";
	if (next === "frozen") return "start";
	if (previous === "frozen") return "end";
	return "none";
}

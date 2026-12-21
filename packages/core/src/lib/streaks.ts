import type { HabitStatus } from "../types/habit";

/**
 * Streak math (ADR 0006 §4): reads only Check-ins and Freeze periods. Dates
 * are local calendar dates (YYYY-MM-DD). The day arithmetic below is pure
 * calendar math on UTC day numbers: no clock, no timezone. `today` is always
 * passed in by the caller.
 */

export interface FreezePeriodDates {
	startDate: string;
	/** null means the Habit is still Frozen. */
	endDate: string | null;
}

export interface StreakSummary {
	streak: number;
	longestStreak: number;
	checkedInToday: boolean;
}

const DAY_MS = 86_400_000;

function dayNumber(date: string): number {
	const [y, m, d] = date.split("-").map(Number);
	return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function computeStreak(input: {
	checkIns: string[];
	freezePeriods: FreezePeriodDates[];
	today: string;
}): StreakSummary {
	const today = dayNumber(input.today);
	const checked = new Set<number>();
	for (const date of input.checkIns) {
		const day = dayNumber(date);
		if (day <= today) checked.add(day);
	}
	const periods = input.freezePeriods.map((p) => ({
		start: dayNumber(p.startDate),
		end: p.endDate === null ? Number.POSITIVE_INFINITY : dayNumber(p.endDate),
	}));
	const isFrozen = (day: number) =>
		periods.some((p) => day >= p.start && day <= p.end);

	let run = 0;
	let longestStreak = 0;
	if (checked.size > 0) {
		for (let day = Math.min(...checked); day <= today; day++) {
			if (checked.has(day)) {
				run++;
			} else if (isFrozen(day)) {
				// Frozen days neither count nor break the Streak.
			} else if (day === today) {
				// Not missed until local midnight.
			} else {
				run = 0;
			}
			if (run > longestStreak) longestStreak = run;
		}
	}

	return {
		streak: run,
		longestStreak,
		checkedInToday: checked.has(today),
	};
}

/**
 * Archived means stopped: it shows a current Streak of 0 and keeps its
 * Longest streak. A display rule applied after the math, which reads only
 * Check-ins and Freeze periods.
 */
export function streakForStatus(
	status: HabitStatus,
	summary: StreakSummary,
): StreakSummary {
	return status === "archived" ? { ...summary, streak: 0 } : summary;
}

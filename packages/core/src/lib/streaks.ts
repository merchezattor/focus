import type { HabitStatus } from "../types/habit";
import { dayNumber } from "./local-dates";

/**
 * Streak math (ADR 0006 §4, amended by ADR 0009): reads only Check-ins,
 * Freeze periods and Vacations. Dates
 * are local calendar dates (YYYY-MM-DD). The day arithmetic below is pure
 * calendar math on UTC day numbers: no clock, no timezone. `today` is always
 * passed in by the caller.
 */

export interface FreezePeriodDates {
	startDate: string;
	/** null means the Habit is still Frozen. */
	endDate: string | null;
}

/** A Vacation's dates (ADR 0009): one range for every Habit, both ends included. */
export interface VacationDates {
	startDate: string;
	endDate: string;
}

export interface StreakSummary {
	streak: number;
	longestStreak: number;
	checkedInToday: boolean;
}

export function computeStreak(input: {
	checkIns: string[];
	freezePeriods: FreezePeriodDates[];
	/** Required, so no caller can forget them: they apply to every Habit. */
	vacations: VacationDates[];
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
	const vacationRanges = input.vacations.map((v) => ({
		start: dayNumber(v.startDate),
		end: dayNumber(v.endDate),
	}));
	// A day in a Freeze period, a Vacation or both is skipped, once.
	const isSkipped = (day: number) =>
		periods.some((p) => day >= p.start && day <= p.end) ||
		vacationRanges.some((v) => day >= v.start && day <= v.end);

	let run = 0;
	let longestStreak = 0;
	if (checked.size > 0) {
		for (let day = Math.min(...checked); day <= today; day++) {
			if (checked.has(day)) {
				run++;
			} else if (isSkipped(day)) {
				// Frozen and Vacation days neither count nor break the Streak.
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
 * Check-ins, Freeze periods and Vacations.
 */
export function streakForStatus(
	status: HabitStatus,
	summary: StreakSummary,
): StreakSummary {
	return status === "archived" ? { ...summary, streak: 0 } : summary;
}

/**
 * Rules about the user's local calendar dates (YYYY-MM-DD), shared by Streak
 * math, Check-ins and every client that offers dates. Pure calendar math on
 * UTC day numbers: no clock, no timezone. `today` is always the client's
 * local date, passed in (ADR 0006 §3).
 */

const DAY_MS = 86_400_000;

/** The widest Check-in range a read accepts: one calendar grid. */
export const MAX_CHECK_IN_RANGE_DAYS = 42;

export function dayNumber(date: string): number {
	const [y, m, d] = date.split("-").map(Number);
	return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

/**
 * True when `date` is later than the client's local `today`. A Check-in may
 * be made or undone for today and any past date, never for a future one.
 */
export function isAfterToday(date: string, today: string): boolean {
	return dayNumber(date) > dayNumber(today);
}

/** The days from `from` to `to`, both included. */
export function daySpan(from: string, to: string): number {
	return dayNumber(to) - dayNumber(from) + 1;
}

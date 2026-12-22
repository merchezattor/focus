import { differenceInCalendarDays, startOfDay } from "date-fns";

/**
 * Whole calendar days from `today` to the Milestone's date: 0 on the day
 * itself, negative once it is past. Same rule as UpcomingMilestonesCard and
 * the Upcoming/Past split on the Milestones page.
 */
export function daysUntilMilestone(
	targetDate: Date | string,
	today: Date,
): number {
	return differenceInCalendarDays(
		startOfDay(new Date(targetDate)),
		startOfDay(today),
	);
}

export function isUpcomingMilestone(
	targetDate: Date | string,
	today: Date,
): boolean {
	return daysUntilMilestone(targetDate, today) >= 0;
}

export function formatDaysLeft(daysLeft: number): string {
	if (daysLeft === 0) return "Today";
	return `in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`;
}

import { describe, expect, it } from "vitest";
import {
	daysUntilMilestone,
	formatDaysLeft,
	isUpcomingMilestone,
} from "../milestoneDays";

const now = new Date(2026, 11, 21, 9, 0, 0);

describe("milestoneDays", () => {
	it("labels the day itself Today", () => {
		expect(formatDaysLeft(0)).toBe("Today");
	});

	it("labels one day left in the singular", () => {
		expect(formatDaysLeft(1)).toBe("in 1 day");
	});

	it("labels several days left in the plural", () => {
		expect(formatDaysLeft(12)).toBe("in 12 days");
	});

	it("counts a Milestone later today as 0 days away", () => {
		expect(daysUntilMilestone(new Date(2026, 11, 21, 23, 59), now)).toBe(0);
	});

	it("counts by calendar day, so 1 hour across midnight is 1 day away", () => {
		const lateEvening = new Date(2026, 11, 21, 23, 30);
		expect(daysUntilMilestone(new Date(2026, 11, 22, 0, 30), lateEvening)).toBe(
			1,
		);
	});

	it("treats a Milestone dated today as upcoming and yesterday as past", () => {
		expect(isUpcomingMilestone(new Date(2026, 11, 21, 0, 0), now)).toBe(true);
		expect(isUpcomingMilestone(new Date(2026, 11, 20, 23, 59), now)).toBe(
			false,
		);
	});
});

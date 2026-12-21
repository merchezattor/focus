import { describe, expect, it } from "vitest";
import {
	dayNumber,
	daySpan,
	isAfterToday,
	MAX_CHECK_IN_RANGE_DAYS,
	userToday,
} from "../local-dates";

describe("userToday", () => {
	// 03:00 on Dec 22 in Bangkok (UTC+7), still Dec 21 in UTC.
	const instant = new Date("2026-12-21T20:00:00Z");

	it("userToday gives the calendar date in the given timezone", () => {
		expect(userToday(instant, "Asia/Bangkok")).toBe("2026-12-22");
		expect(userToday(instant, "UTC")).toBe("2026-12-21");
	});

	it("userToday honours a non-default timezone", () => {
		expect(userToday(instant, "America/New_York")).toBe("2026-12-21");
		expect(
			userToday(new Date("2026-12-21T02:00:00Z"), "America/New_York"),
		).toBe("2026-12-20");
	});

	it("rolls over at local midnight, not UTC midnight", () => {
		expect(userToday(new Date("2026-12-21T16:59:59Z"), "Asia/Bangkok")).toBe(
			"2026-12-21",
		);
		expect(userToday(new Date("2026-12-21T17:00:00Z"), "Asia/Bangkok")).toBe(
			"2026-12-22",
		);
	});

	it("throws for an unknown timezone", () => {
		expect(() => userToday(instant, "Mars/Olympus")).toThrow(RangeError);
	});
});

describe("isAfterToday", () => {
	it("is false for today itself", () => {
		expect(isAfterToday("2026-12-21", "2026-12-21")).toBe(false);
	});

	it("is false for any past date, however old", () => {
		expect(isAfterToday("2026-12-20", "2026-12-21")).toBe(false);
		expect(isAfterToday("2019-01-01", "2026-12-21")).toBe(false);
	});

	it("is true for tomorrow", () => {
		expect(isAfterToday("2026-12-22", "2026-12-21")).toBe(true);
	});

	it("compares across month and year ends", () => {
		expect(isAfterToday("2027-01-01", "2026-12-31")).toBe(true);
		expect(isAfterToday("2026-12-31", "2027-01-01")).toBe(false);
		expect(isAfterToday("2024-03-01", "2024-02-29")).toBe(true);
	});
});

describe("daySpan", () => {
	it("counts both ends: one day is a span of 1", () => {
		expect(daySpan("2026-12-21", "2026-12-21")).toBe(1);
	});

	it("counts the days of a month, leap February included", () => {
		expect(daySpan("2026-12-01", "2026-12-31")).toBe(31);
		expect(daySpan("2024-02-01", "2024-02-29")).toBe(29);
	});
});

describe("dayNumber", () => {
	it("advances by one per calendar day across a year end", () => {
		expect(dayNumber("2027-01-01") - dayNumber("2026-12-31")).toBe(1);
	});
});

describe("MAX_CHECK_IN_RANGE_DAYS", () => {
	it("is one calendar grid: six weeks", () => {
		expect(MAX_CHECK_IN_RANGE_DAYS).toBe(42);
	});
});

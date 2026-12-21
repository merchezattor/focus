import { describe, expect, it } from "vitest";
import {
	DEFAULT_TIME_ZONE,
	InvalidTimeZoneError,
	userTimeZone,
	userTodayNow,
} from "../user-time-zone";

describe("userTimeZone", () => {
	it("defaults to Asia/Bangkok when FOCUS_TIMEZONE is unset or empty", () => {
		expect(DEFAULT_TIME_ZONE).toBe("Asia/Bangkok");
		expect(userTimeZone({})).toBe("Asia/Bangkok");
		expect(userTimeZone({ FOCUS_TIMEZONE: "" })).toBe("Asia/Bangkok");
		expect(userTimeZone({ FOCUS_TIMEZONE: "  " })).toBe("Asia/Bangkok");
	});

	it("honours a non-default FOCUS_TIMEZONE", () => {
		expect(userTimeZone({ FOCUS_TIMEZONE: "America/Los_Angeles" })).toBe(
			"America/Los_Angeles",
		);
	});

	it("fails clearly on an invalid FOCUS_TIMEZONE", () => {
		const read = () => userTimeZone({ FOCUS_TIMEZONE: "Mars/Olympus" });
		expect(read).toThrow(InvalidTimeZoneError);
		expect(read).toThrow(
			'FOCUS_TIMEZONE "Mars/Olympus" is not a valid IANA timezone',
		);
	});
});

describe("userTodayNow", () => {
	const instant = new Date("2026-12-21T20:00:00Z");

	it("is today in Bangkok by default, ahead of UTC", () => {
		expect(userTodayNow(instant, {})).toEqual({
			today: "2026-12-22",
			timeZone: "Asia/Bangkok",
		});
	});

	it("is today in the configured timezone", () => {
		expect(
			userTodayNow(instant, { FOCUS_TIMEZONE: "America/Los_Angeles" }),
		).toEqual({ today: "2026-12-21", timeZone: "America/Los_Angeles" });
	});

	it("fails on an invalid timezone instead of falling back", () => {
		expect(() => userTodayNow(instant, { FOCUS_TIMEZONE: "Nope" })).toThrow(
			InvalidTimeZoneError,
		);
	});
});

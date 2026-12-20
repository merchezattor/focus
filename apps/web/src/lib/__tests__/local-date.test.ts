import { afterEach, describe, expect, it } from "vitest";
import { toLocalDateString } from "../local-date";

describe("toLocalDateString", () => {
	const originalTz = process.env.TZ;

	afterEach(() => {
		if (originalTz === undefined) delete process.env.TZ;
		else process.env.TZ = originalTz;
	});

	it("uses the device's local date, not UTC (Los Angeles evening)", () => {
		process.env.TZ = "America/Los_Angeles";
		// 05:30 UTC on the 21st is 21:30 on the 20th in Los Angeles.
		expect(toLocalDateString(new Date("2026-12-21T05:30:00Z"))).toBe(
			"2026-12-20",
		);
	});

	it("uses the device's local date, not UTC (Auckland morning)", () => {
		process.env.TZ = "Pacific/Auckland";
		// 20:00 UTC on the 20th is 09:00 on the 21st in Auckland.
		expect(toLocalDateString(new Date("2026-12-20T20:00:00Z"))).toBe(
			"2026-12-21",
		);
	});

	it("switches day at local midnight", () => {
		process.env.TZ = "America/Los_Angeles";
		expect(toLocalDateString(new Date(2026, 11, 20, 23, 59, 59))).toBe(
			"2026-12-20",
		);
		expect(toLocalDateString(new Date(2026, 11, 21, 0, 0, 0))).toBe(
			"2026-12-21",
		);
	});

	it("pads month and day", () => {
		expect(toLocalDateString(new Date(2026, 0, 5, 12))).toBe("2026-01-05");
	});
});

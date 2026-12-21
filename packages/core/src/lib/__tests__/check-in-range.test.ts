import { describe, expect, it } from "vitest";
import { checkInRangeQuerySchema, checkInRangeSchema } from "../../types/habit";
import { MAX_MCP_CHECK_IN_RANGE_DAYS } from "../local-dates";

describe("check-in range schemas", () => {
	it("the web range stays capped at 42 days", () => {
		expect(
			checkInRangeQuerySchema.safeParse({
				from: "2026-12-01",
				to: "2027-01-11",
			}).success,
		).toBe(true);
		expect(
			checkInRangeQuerySchema.safeParse({
				from: "2026-12-01",
				to: "2027-01-12",
			}).success,
		).toBe(false);
	});

	it("the MCP range is capped at 366 days, both ends included", () => {
		const schema = checkInRangeSchema(MAX_MCP_CHECK_IN_RANGE_DAYS);
		expect(
			schema.safeParse({ from: "2024-01-01", to: "2024-12-31" }).success,
		).toBe(true);
		expect(
			schema.safeParse({ from: "2026-01-01", to: "2027-01-02" }).success,
		).toBe(false);
	});

	it("refuses a range whose from is after its to", () => {
		const schema = checkInRangeSchema(MAX_MCP_CHECK_IN_RANGE_DAYS);
		expect(
			schema.safeParse({ from: "2026-12-02", to: "2026-12-01" }).success,
		).toBe(false);
	});
});

import { describe, expect, it } from "vitest";
import {
	createVacationInputSchema,
	updateVacationInputSchema,
} from "../vacation";

describe("createVacationInputSchema", () => {
	it("takes a start and an end date as local dates YYYY-MM-DD", () => {
		expect(
			createVacationInputSchema.safeParse({
				startDate: "2026-12-10",
				endDate: "2026-12-20",
			}).success,
		).toBe(true);
	});

	it("requires both dates", () => {
		expect(
			createVacationInputSchema.safeParse({ startDate: "2026-12-10" }).success,
		).toBe(false);
		expect(
			createVacationInputSchema.safeParse({ endDate: "2026-12-10" }).success,
		).toBe(false);
	});

	it.each([
		"12/10/2026",
		"2026-12-10T00:00:00Z",
		"2026-13-01",
		"",
	])("refuses the date %j", (startDate) => {
		expect(
			createVacationInputSchema.safeParse({
				startDate,
				endDate: "2026-12-20",
			}).success,
		).toBe(false);
	});

	it("takes title null as no title, like an update", () => {
		const parsed = createVacationInputSchema.safeParse({
			title: null,
			startDate: "2026-12-10",
			endDate: "2026-12-20",
		});
		expect(parsed.success).toBe(true);
		expect(parsed.data?.title).toBeNull();
	});

	it("takes an optional title of 1 to 100 characters", () => {
		const dates = { startDate: "2026-12-10", endDate: "2026-12-20" };
		expect(
			createVacationInputSchema.safeParse({ ...dates, title: "Chiang Mai" })
				.success,
		).toBe(true);
		expect(
			createVacationInputSchema.safeParse({ ...dates, title: "  " }).success,
		).toBe(false);
		expect(
			createVacationInputSchema.safeParse({ ...dates, title: "x".repeat(101) })
				.success,
		).toBe(false);
	});
});

describe("updateVacationInputSchema", () => {
	it("accepts any subset of fields, and null to clear the title", () => {
		expect(updateVacationInputSchema.safeParse({}).success).toBe(true);
		expect(updateVacationInputSchema.safeParse({ title: null }).success).toBe(
			true,
		);
		expect(
			updateVacationInputSchema.safeParse({ endDate: "2026-12-21" }).success,
		).toBe(true);
	});
});

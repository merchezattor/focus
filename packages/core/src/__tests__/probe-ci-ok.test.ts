import { describe, expect, it } from "vitest";

describe("ci-ok probe", () => {
	it("fails on purpose so ci-ok must go red", () => {
		expect(1).toBe(2);
	});
});

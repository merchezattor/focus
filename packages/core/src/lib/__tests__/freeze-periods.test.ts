import { describe, expect, it } from "vitest";
import { type FreezeTransition, freezeTransition } from "../freeze-periods";

describe("freezeTransition", () => {
	const cases: Array<
		[
			"working" | "frozen" | "archived",
			"working" | "frozen" | "archived" | undefined,
			FreezeTransition,
		]
	> = [
		["working", "frozen", "start"],
		["archived", "frozen", "start"],
		["frozen", "working", "end"],
		["frozen", "archived", "end"],
		["frozen", "frozen", "none"],
		["working", "archived", "none"],
		["archived", "working", "none"],
		["working", "working", "none"],
		["working", undefined, "none"],
		["frozen", undefined, "none"],
	];

	it.each(cases)("%s -> %s is %s", (previous, next, expected) => {
		expect(freezeTransition(previous, next)).toBe(expected);
	});
});

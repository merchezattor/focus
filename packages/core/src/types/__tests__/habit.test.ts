import { describe, expect, it } from "vitest";
import {
	createHabitInputSchema,
	isSingleEmoji,
	updateHabitInputSchema,
} from "../habit";

describe("isSingleEmoji", () => {
	it.each(["🧘", "🇺🇦", "1️⃣", "👩‍💻", "❤️"])("accepts %s", (value) => {
		expect(isSingleEmoji(value)).toBe(true);
	});

	it.each(["", "a", "ab", "🧘🧘", "🧘a", " "])("rejects %j", (value) => {
		expect(isSingleEmoji(value)).toBe(false);
	});
});

describe("createHabitInputSchema", () => {
	it("accepts a title and an emoji", () => {
		expect(
			createHabitInputSchema.safeParse({ title: "Meditate", emoji: "🧘" })
				.success,
		).toBe(true);
	});

	it("requires a title", () => {
		expect(createHabitInputSchema.safeParse({ emoji: "🧘" }).success).toBe(
			false,
		);
		expect(
			createHabitInputSchema.safeParse({ title: "   ", emoji: "🧘" }).success,
		).toBe(false);
	});

	it("requires an emoji", () => {
		expect(
			createHabitInputSchema.safeParse({ title: "Meditate" }).success,
		).toBe(false);
		expect(
			createHabitInputSchema.safeParse({ title: "Meditate", emoji: "" })
				.success,
		).toBe(false);
		expect(
			createHabitInputSchema.safeParse({ title: "Meditate", emoji: "ab" })
				.success,
		).toBe(false);
	});

	it("does not accept a status: a new Habit always starts Working", () => {
		const result = createHabitInputSchema.safeParse({
			title: "Meditate",
			emoji: "🧘",
			status: "frozen",
		});
		expect(result.success).toBe(true);
		expect(result.data).not.toHaveProperty("status");
	});
});

describe("updateHabitInputSchema", () => {
	it("allows clearing the Goal link and the description", () => {
		const result = updateHabitInputSchema.safeParse({
			goalId: null,
			description: null,
		});
		expect(result.success).toBe(true);
	});

	it("requires localDate when status is set", () => {
		expect(updateHabitInputSchema.safeParse({ status: "frozen" }).success).toBe(
			false,
		);
		expect(
			updateHabitInputSchema.safeParse({
				status: "frozen",
				localDate: "2026-12-20",
			}).success,
		).toBe(true);
	});

	it("rejects an invalid localDate", () => {
		for (const localDate of ["2026-13-01", "2026-02-30", "20-12-2026", ""]) {
			expect(
				updateHabitInputSchema.safeParse({ status: "frozen", localDate })
					.success,
			).toBe(false);
		}
	});

	it("rejects Complete: that is a project status", () => {
		expect(
			updateHabitInputSchema.safeParse({
				status: "complete",
				localDate: "2026-12-20",
			}).success,
		).toBe(false);
	});

	it("rejects an invalid emoji on edit", () => {
		expect(updateHabitInputSchema.safeParse({ emoji: "x" }).success).toBe(
			false,
		);
	});
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { createHabit } from "@/test/fixtures";
import {
	HabitOrderOutOfDateError,
	mergeVisibleOrder,
	sendHabitOrder,
} from "../habit-order";

const habit = (id: string) => createHabit({ id });
const ids = (habits: { id: string }[]) => habits.map((h) => h.id);

describe("mergeVisibleOrder", () => {
	const all = ["a", "b", "c", "d"].map(habit);

	it("is the dragged list itself when every Habit is shown", () => {
		const dragged = ["c", "a", "d", "b"].map(habit);
		expect(ids(mergeVisibleOrder(all, dragged))).toEqual(["c", "a", "d", "b"]);
	});

	it("fills the slots of the shown Habits and leaves the hidden ones where they are", () => {
		// b and d are hidden by a filter. a and c swap, in the slots 0 and 2.
		const dragged = ["c", "a"].map(habit);
		expect(ids(mergeVisibleOrder(all, dragged))).toEqual(["c", "b", "a", "d"]);
	});

	it("changes nothing for a single shown Habit", () => {
		expect(ids(mergeVisibleOrder(all, [habit("c")]))).toEqual([
			"a",
			"b",
			"c",
			"d",
		]);
	});

	it("takes the Habit objects from the dragged list", () => {
		const moved = createHabit({ id: "a", title: "Moved" });
		const merged = mergeVisibleOrder(all, [habit("b"), moved]);
		expect(merged.find((h) => h.id === "a")?.title).toBe("Moved");
	});
});

describe("sendHabitOrder", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("PUTs the whole order as ids", async () => {
		const fetchMock = vi.fn().mockResolvedValue({ ok: true });
		vi.stubGlobal("fetch", fetchMock);
		await sendHabitOrder(["c", "a", "b"]);
		expect(fetchMock).toHaveBeenCalledWith("/api/habits/order", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids: ["c", "a", "b"] }),
		});
	});

	it("rejects when the server refuses", async () => {
		vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
		await expect(sendHabitOrder(["a"])).rejects.toThrow();
		await expect(sendHabitOrder(["a"])).rejects.not.toBeInstanceOf(
			HabitOrderOutOfDateError,
		);
	});

	it("rejects with HabitOrderOutOfDateError on a 409", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue({ ok: false, status: 409 }),
		);
		await expect(sendHabitOrder(["a"])).rejects.toBeInstanceOf(
			HabitOrderOutOfDateError,
		);
	});
});

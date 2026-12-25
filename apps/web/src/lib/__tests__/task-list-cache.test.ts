import { describe, expect, it } from "vitest";
import { createTask } from "@/test/fixtures";
import {
	applyRowChange,
	revertRowChange,
	type TaskRowChange,
} from "../task-list-cache";

const a = createTask({ id: "a", title: "A", status: "cold", planDate: null });
const b = createTask({ id: "b", title: "B", status: "cold" });
const c = createTask({ id: "c", title: "C", status: "cold" });

const archive: TaskRowChange = {
	kind: "update",
	patch: { status: "archived" },
};
const remove: TaskRowChange = { kind: "delete" };
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("applyRowChange", () => {
	it("removes a task that leaves the list and keeps every other row as it was", () => {
		const rows = [a, b, c];

		const next = applyRowChange(rows, "b", archive, "cold");

		expect(ids(next)).toEqual(["a", "c"]);
		expect(next[0]).toBe(a);
		expect(next[1]).toBe(c);
	});

	it("removes a deleted task", () => {
		expect(ids(applyRowChange([a, b], "a", remove, "cold"))).toEqual(["b"]);
	});

	it("updates a task in place when it still belongs to the list", () => {
		const change: TaskRowChange = {
			kind: "update",
			patch: { title: "A2", planDate: "2026-12-21T00:00:00.000Z" },
		};

		const next = applyRowChange([a, b], "a", change, "cold");

		expect(ids(next)).toEqual(["a", "b"]);
		expect(next[0]).toMatchObject({ title: "A2", status: "cold" });
		expect(next[0].planDate).toEqual(new Date("2026-12-21T00:00:00.000Z"));
		expect(next[1]).toBe(b);
	});

	it("removes a reopened task from the done list", () => {
		const done = createTask({
			id: "d",
			status: "done",
			completedAt: new Date(2026, 11, 1),
		});
		const reopen: TaskRowChange = { kind: "update", patch: { status: "todo" } };

		expect(applyRowChange([done], "d", reopen, "done")).toEqual([]);
	});
});

describe("revertRowChange", () => {
	it("puts a removed task back between the rows it sat between, even after another row left", () => {
		const order = ["a", "b", "c"];
		// b left, then a left: only c is in the cache when b's request fails.
		const rows = [c];

		const next = revertRowChange(rows, b, archive, order, "cold");

		expect(ids(next)).toEqual(["b", "c"]);
		expect(next[0]).toBe(b);
	});

	it("puts a task that was last back last", () => {
		const next = revertRowChange([a, b], c, remove, ["a", "b", "c"], "cold");

		expect(ids(next)).toEqual(["a", "b", "c"]);
	});

	it("puts back only the fields a failed update changed, keeping a later change to the same row", () => {
		const change: TaskRowChange = {
			kind: "update",
			patch: { title: "A2" },
		};
		// The title was changed by this update, then the priority by another one.
		const now = {
			...applyRowChange([a], "a", change, "cold")[0],
			priority: "p1" as const,
		};

		const next = revertRowChange([now, b], a, change, ["a", "b"], "cold");

		expect(next[0]).toMatchObject({ title: "A", priority: "p1" });
		expect(next[1]).toBe(b);
	});

	it("puts nothing back when the task was not in the list when the change was made", () => {
		// An Edit dialog still open on a task that already left the list.
		const left = createTask({ id: "x", title: "X", status: "todo" });
		const change: TaskRowChange = { kind: "update", patch: { title: "X2" } };

		const next = revertRowChange([a, b], left, change, ["a", "b"], "cold");

		expect(next).toEqual([a, b]);
	});

	it("puts nothing back when the task is already in the list", () => {
		const next = revertRowChange([a, b], a, archive, ["a", "b"], "cold");

		expect(next).toEqual([a, b]);
	});
});

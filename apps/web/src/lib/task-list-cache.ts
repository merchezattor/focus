import type { Task } from "@/types";

/** The fields `PATCH /api/tasks/:id` takes. Dates are ISO strings, as sent. */
export interface TaskPatch {
	title?: string;
	description?: string;
	projectId?: string | null;
	priority?: Task["priority"];
	status?: Task["status"];
	orderNum?: number;
	dueDate?: string | null;
	planDate?: string | null;
}

export type TaskRowChange =
	| { kind: "update"; patch: TaskPatch }
	| { kind: "delete" };

/** The task lists a table can show. Each is the tasks with that one status. */
export type TaskListName = "cold" | "done";

const toDate = (iso: string | null | undefined) => (iso ? new Date(iso) : null);

/** The task as it is once the server has saved `patch`. */
export function applyTaskPatch(task: Task, patch: TaskPatch): Task {
	const { dueDate, planDate, ...plain } = patch;
	const next: Task = { ...task, ...plain };
	if ("dueDate" in patch) next.dueDate = toDate(dueDate);
	if ("planDate" in patch) next.planDate = toDate(planDate);
	if (patch.status !== undefined && patch.status !== task.status) {
		next.completedAt = patch.status === "done" ? new Date() : null;
	}
	return next;
}

/** `current` with the fields `patch` set put back to their values in `before`. */
export function restoreTaskFields(
	current: Task,
	before: Task,
	patch: TaskPatch,
): Task {
	const restored: Task = { ...current };
	for (const key of Object.keys(patch) as (keyof TaskPatch)[]) {
		(restored as Record<string, unknown>)[key] = before[key];
	}
	if ("status" in patch) restored.completedAt = before.completedAt;
	return restored;
}

const belongsTo = (list: TaskListName, task: Task) => task.status === list;

/** The rows of `list` once `change` is made to the task. Other rows keep their identity. */
export function applyRowChange(
	rows: Task[],
	taskId: string,
	change: TaskRowChange,
	list: TaskListName,
): Task[] {
	const next: Task[] = [];
	for (const row of rows) {
		if (row.id !== taskId) {
			next.push(row);
		} else if (change.kind === "update") {
			const updated = applyTaskPatch(row, change.patch);
			if (belongsTo(list, updated)) next.push(updated);
		}
	}
	return next;
}

/**
 * Undo one failed change on the rows as they are now, not on a snapshot of the
 * list: another row's change that settled in between stays. `before` is the
 * task as it was, `order` the ids of the list before the change.
 */
export function revertRowChange(
	rows: Task[],
	before: Task,
	change: TaskRowChange,
	order: string[],
	list: TaskListName,
): Task[] {
	// An open Edit dialog can change a task that already left this list (its
	// `before` is then the dialog's copy). Its failure has nothing to undo here.
	if (!order.includes(before.id)) return rows;

	const present = rows.some((r) => r.id === before.id);
	const stayed =
		change.kind === "update" &&
		belongsTo(list, applyTaskPatch(before, change.patch));

	if (stayed) {
		const { patch } = change;
		return rows.map((r) =>
			r.id === before.id ? restoreTaskFields(r, before, patch) : r,
		);
	}
	if (present) return rows;

	// Rows that left meanwhile can't anchor it, so it goes before the first of
	// its old followers still here: that is its earlier place, not a fixed index
	// that other rows leaving or arriving would have moved.
	const after = order.slice(order.indexOf(before.id) + 1);
	const at = rows.findIndex((r) => after.includes(r.id));
	return at === -1
		? [...rows, before]
		: [...rows.slice(0, at), before, ...rows.slice(at)];
}

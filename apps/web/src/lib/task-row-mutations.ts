import {
	type QueryClient,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import type { Task } from "@/types";
import {
	PROJECT_STATS_QUERY_KEY,
	TASK_COUNTS_QUERY_KEY,
	TASKS_QUERY_KEY,
	tasksQuery,
} from "./queries";
import {
	applyRowChange,
	revertRowChange,
	type TaskListName,
	type TaskRowChange,
} from "./task-list-cache";

export const TASK_ROW_MUTATION_KEY = ["task-row"] as const;

/**
 * Everything that shows tasks or counts of them: the task lists (Backlog,
 * Completed, Today, Calendar), the sidebar's Backlog and Today counts, and
 * Today's project stats.
 */
export function invalidateTaskViews(queryClient: QueryClient) {
	return Promise.all(
		[TASKS_QUERY_KEY, TASK_COUNTS_QUERY_KEY, PROJECT_STATS_QUERY_KEY].map(
			(queryKey) => queryClient.invalidateQueries({ queryKey }),
		),
	);
}

/** Send one change to the server. Rejects when the server refuses. */
export async function sendTaskChange(
	taskId: string,
	change: TaskRowChange,
): Promise<void> {
	const res =
		change.kind === "delete"
			? await fetch(`/api/tasks/${taskId}`, { method: "DELETE" })
			: await fetch(`/api/tasks/${taskId}`, {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(change.patch),
				});
	if (!res.ok) throw new Error(`Task request failed: ${res.status}`);
}

export interface TaskRowVariables {
	task: Task;
	change: TaskRowChange;
	/** The table the row is in. */
	list: TaskListName;
	/** The toast when the server refuses: it names the action. */
	failure: string;
	/** A toast for when the server saved the change. */
	success?: string;
	/**
	 * Called when the change is put back. These live in the variables, not in
	 * `mutate`'s own callbacks, because those only run for the latest call.
	 */
	onRollback?: () => void;
}

interface Rollback {
	key: readonly unknown[];
	before: Task;
	order: string[];
}

/**
 * One change to one row of a task table, made optimistically: the cached list
 * changes first, the request follows, and a refusal puts back that row only,
 * with an error toast. It is shared by the Backlog and Completed tables.
 *
 * Several can run at once, on different rows:
 * - `cancelQueries` drops a refetch that started earlier, whose answer is
 *   older than this change and would bring the row back;
 * - a failure reverts its own row on the list as it is now, never a snapshot
 *   of the whole list, so another row's change is not undone;
 * - the lists are refetched only when the last one settles. An earlier refetch
 *   would read a server that has not yet saved the others.
 */
export function useTaskRowMutation() {
	const queryClient = useQueryClient();

	return useMutation<void, Error, TaskRowVariables, Rollback>({
		mutationKey: TASK_ROW_MUTATION_KEY,
		mutationFn: ({ task, change }) => sendTaskChange(task.id, change),
		onMutate: async ({ task, change, list }) => {
			await queryClient.cancelQueries({ queryKey: TASKS_QUERY_KEY });
			const key = tasksQuery(list).queryKey;
			const rows = queryClient.getQueryData<Task[]>(key) ?? [];
			const rollback: Rollback = {
				key,
				before: rows.find((r) => r.id === task.id) ?? task,
				order: rows.map((r) => r.id),
			};
			queryClient.setQueryData<Task[]>(key, (old) =>
				applyRowChange(old ?? [], task.id, change, list),
			);
			return rollback;
		},
		onSuccess: (_data, { success }) => {
			if (success) toast.success(success);
		},
		onError: (error, { change, list, failure, onRollback }, rollback) => {
			console.error(error);
			if (rollback) {
				queryClient.setQueryData<Task[]>(rollback.key, (old) =>
					revertRowChange(
						old ?? [],
						rollback.before,
						change,
						rollback.order,
						list,
					),
				);
			}
			onRollback?.();
			toast.error(failure);
		},
		// Still `pending` while it runs, so 1 means no other row change is open.
		onSettled: () => {
			if (
				queryClient.isMutating({ mutationKey: TASK_ROW_MUTATION_KEY }) === 1
			) {
				void invalidateTaskViews(queryClient);
			}
		},
	});
}

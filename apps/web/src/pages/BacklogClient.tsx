"use client";

import { useQueryClient } from "@tanstack/react-query";
import { startOfDay } from "date-fns";
import { useEffect, useMemo, useState } from "react";
import { BacklogTable } from "@/components/features/tasks/BacklogTable";
import { EditTaskDialog } from "@/components/features/tasks/EditTaskDialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
	applyTaskPatch,
	restoreTaskFields,
	type TaskPatch,
	type TaskRowChange,
} from "@/lib/task-list-cache";
import {
	invalidateTaskViews,
	useTaskRowMutation,
} from "@/lib/task-row-mutations";
import type { Project, Task } from "@/types";

interface BacklogClientProps {
	/** The Backlog query's tasks: the table always shows what the cache holds. */
	tasks: Task[];
	projects: Project[];
}

export function BacklogClient({ tasks, projects }: BacklogClientProps) {
	const queryClient = useQueryClient();
	const [hasMounted, setHasMounted] = useState(false);
	// The task as the open Edit dialog knows it. It stays when a save takes the
	// row out of the Backlog, so the dialog does not close under the user.
	const [editingTask, setEditingTask] = useState<Task | null>(null);
	const { mutate } = useTaskRowMutation();

	useEffect(() => {
		setHasMounted(true);
	}, []);

	const mutateRow = (task: Task, change: TaskRowChange, failure: string) =>
		mutate({ task, change, list: "cold", failure });
	const updateRow = (
		task: Task,
		patch: TaskPatch,
		failure: string,
		onRollback?: () => void,
	) =>
		mutate({
			task,
			change: { kind: "update", patch },
			list: "cold",
			failure,
			onRollback,
		});

	const handleSave = (patch: TaskPatch) => {
		const task = editingTask;
		if (!task) return;
		// The dialog compares the next edit with this task, so it takes the change
		// too, and gives it back when the save fails.
		setEditingTask(applyTaskPatch(task, patch));
		updateRow(task, patch, "Failed to save task", () =>
			setEditingTask((current) =>
				current?.id === task.id
					? restoreTaskFields(current, task, patch)
					: current,
			),
		);
	};

	const projectsMap = useMemo(
		() => new Map(projects.map((p) => [p.id, p])),
		[projects],
	);

	return (
		<div className="@container/main flex flex-1 flex-col gap-4 h-full">
			{hasMounted ? (
				<BacklogTable
					tasks={tasks}
					projects={projectsMap}
					onEdit={setEditingTask}
					onStartWork={(task) =>
						updateRow(task, { status: "todo" }, "Failed to move task to work")
					}
					onPlanForToday={(task) =>
						updateRow(
							task,
							{ planDate: startOfDay(new Date()).toISOString() },
							"Failed to plan task for today",
						)
					}
					onArchive={(task) =>
						updateRow(task, { status: "archived" }, "Failed to archive task")
					}
					onDelete={(task) =>
						mutateRow(task, { kind: "delete" }, "Failed to delete task")
					}
				/>
			) : (
				<div className="rounded-lg border">
					<div className="flex items-center justify-between gap-3 border-b px-4 py-3">
						<div className="flex gap-2">
							<Skeleton className="h-8 w-48" />
							<Skeleton className="h-8 w-24" />
						</div>
						<div className="flex gap-2">
							<Skeleton className="h-8 w-24" />
							<Skeleton className="h-8 w-28" />
						</div>
					</div>
					<div className="space-y-3 p-4">
						{Array.from({ length: 6 }, (_, index) => (
							<div
								key={`backlog-skeleton-${index + 1}`}
								className="grid grid-cols-[2.5fr_1.3fr_0.9fr_1fr_56px] gap-3"
							>
								<Skeleton className="h-10 w-full" />
								<Skeleton className="h-10 w-full" />
								<Skeleton className="h-10 w-full" />
								<Skeleton className="h-10 w-full" />
								<Skeleton className="h-10 w-full" />
							</div>
						))}
					</div>
				</div>
			)}

			{editingTask && (
				<EditTaskDialog
					task={editingTask}
					projects={projects}
					onSave={handleSave}
					// The dialog's own buttons (Complete, Backlog, Archive, Delete,
					// comments) still send their own request, then refresh.
					onTaskUpdated={() => void invalidateTaskViews(queryClient)}
					open={true}
					onOpenChange={(open) => !open && setEditingTask(null)}
					trigger={null}
				/>
			)}
		</div>
	);
}

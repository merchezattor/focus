"use client";

import { CheckCircle2, RotateCcw } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { useTaskRowMutation } from "@/lib/task-row-mutations";
import type { Project, Task } from "@/types";

interface CompletedClientProps {
	/** The Completed query's tasks: the table always shows what the cache holds. */
	tasks: Task[];
	projects: Project[];
}

export function CompletedClient({ tasks, projects }: CompletedClientProps) {
	const { mutate } = useTaskRowMutation();

	// The row leaves the table at once; a refusal puts it back.
	const handleReopen = (task: Task) =>
		mutate({
			task,
			change: { kind: "update", patch: { status: "todo" } },
			list: "done",
			failure: "Failed to reopen task",
			success: "Task moved back to active",
		});

	const projectsMap = useMemo(
		() => new Map(projects.map((p) => [p.id, p])),
		[projects],
	);

	const formatDate = (date: Date | null | undefined) => {
		if (!date) return "—";
		return new Date(date).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	};

	if (tasks.length === 0) {
		return (
			<div className="flex flex-1 flex-col items-center justify-center gap-4 py-12 text-center">
				<div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
					<CheckCircle2 className="h-8 w-8 text-muted-foreground" />
				</div>
				<div className="space-y-2">
					<h3 className="text-lg font-semibold">No completed tasks</h3>
					<p className="text-sm text-muted-foreground">
						Tasks you finish will appear here.
					</p>
				</div>
			</div>
		);
	}

	return (
		<div className="@container/main flex flex-1 flex-col gap-4 h-full">
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead className="w-[300px]">Task</TableHead>
						<TableHead>Project</TableHead>
						<TableHead>Completed</TableHead>
						<TableHead className="text-right">Actions</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{tasks.map((task) => {
						const project = task.projectId
							? projectsMap.get(task.projectId)
							: null;
						return (
							<TableRow key={task.id}>
								<TableCell className="font-medium">{task.title}</TableCell>
								<TableCell>
									{project ? (
										<div className="flex items-center gap-2">
											<div
												className="h-2 w-2 rounded-full"
												style={{ backgroundColor: project.color }}
											/>
											{project.name}
										</div>
									) : (
										<span className="text-muted-foreground">Inbox</span>
									)}
								</TableCell>
								<TableCell>
									<div className="text-muted-foreground">
										{formatDate(task.completedAt ?? task.updatedAt)}
									</div>
								</TableCell>
								<TableCell className="text-right">
									<Button
										variant="outline"
										size="sm"
										onClick={() => handleReopen(task)}
									>
										<RotateCcw className="mr-2 h-4 w-4" />
										Reopen
									</Button>
								</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
		</div>
	);
}

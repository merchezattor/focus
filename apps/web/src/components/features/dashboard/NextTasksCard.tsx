"use client";

import type { ReactNode } from "react";
import { TaskItem } from "@/components/features/tasks/TaskItem";
import { Card, CardContent } from "@/components/ui/card";
import type {
	GroupedNextTasks,
	NextTaskGroupKey,
	NextTaskSelection,
} from "./task-groups";

interface NextTasksCardProps {
	groups: GroupedNextTasks;
	/** The Habits group, shown first. `null` when there is nothing to show. */
	habitsGroup?: ReactNode;
	onToggle: (id: string, done: boolean) => void;
	onEdit: (task: NextTaskSelection["task"]) => void;
}

const groupLabels: Record<NextTaskGroupKey, string> = {
	roadmap: "Roadmaps",
	board: "Kanban",
	list: "List",
};

const groupOrder: NextTaskGroupKey[] = ["roadmap", "board", "list"];

export function NextTasksCard({
	groups,
	habitsGroup,
	onToggle,
	onEdit,
}: NextTasksCardProps) {
	const visibleGroups = groupOrder.filter(
		(groupKey) => groups[groupKey].length > 0,
	);
	const hasTasks = visibleGroups.length > 0;

	return (
		<Card className="min-h-0 flex-1" data-testid="today-task-list">
			<CardContent className="min-h-0 flex-1 overflow-y-auto pt-3">
				{!hasTasks && !habitsGroup ? (
					<div className="py-8 text-sm text-muted-foreground">
						No upcoming tasks yet.
					</div>
				) : (
					<div className="space-y-8">
						{habitsGroup}
						{!hasTasks && (
							<div className="text-sm text-muted-foreground">
								No upcoming tasks yet.
							</div>
						)}
						{visibleGroups.map((groupKey) => (
							<section key={groupKey}>
								<h2 className="mb-4 border-b px-1 pb-2 text-sm font-bold">
									{groupLabels[groupKey]}
								</h2>
								<div className="space-y-3">
									{groups[groupKey].map((entry) => (
										<TaskItem
											key={entry.task.id}
											task={entry.task}
											onToggle={onToggle}
											onEdit={onEdit}
											projectName={entry.projectName}
											projectColor={entry.projectColor}
											parentTitle={entry.parentTitle}
											showOrigin={true}
										/>
									))}
								</div>
							</section>
						))}
					</div>
				)}
			</CardContent>
		</Card>
	);
}

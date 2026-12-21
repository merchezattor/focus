"use client";

import { Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Habit, HabitStreak } from "@/types";
import { HABIT_STATUS_OPTIONS } from "./HabitDialog";

interface HabitListProps {
	habits: Habit[];
	streaks: Record<string, HabitStreak>;
	onEdit: (habit: Habit) => void;
	onDelete: (habit: Habit) => void;
}

const statusLabel = (status: Habit["status"]) =>
	HABIT_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status;

export function HabitList({
	habits,
	streaks,
	onEdit,
	onDelete,
}: HabitListProps) {
	return (
		<ul className="divide-y rounded-lg border">
			{habits.map((habit) => (
				<li
					key={habit.id}
					data-testid="habit-row"
					className="flex items-center gap-3 p-3"
				>
					<span className="text-2xl" aria-hidden="true">
						{habit.emoji}
					</span>
					<div className="min-w-0 flex-1">
						<div className="truncate font-medium">{habit.title}</div>
						{habit.description && (
							<div className="truncate text-sm text-muted-foreground">
								{habit.description}
							</div>
						)}
					</div>
					<div
						className="shrink-0 text-right text-xs text-muted-foreground"
						data-testid="habit-streaks"
					>
						<div>Streak {streaks[habit.id]?.streak ?? 0}</div>
						<div>Longest {streaks[habit.id]?.longestStreak ?? 0}</div>
					</div>
					<Badge variant="secondary">{statusLabel(habit.status)}</Badge>
					<Button
						variant="ghost"
						size="icon"
						aria-label={`Edit ${habit.title}`}
						onClick={() => onEdit(habit)}
					>
						<Pencil className="h-4 w-4" />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						aria-label={`Delete ${habit.title}`}
						onClick={() => onDelete(habit)}
					>
						<Trash2 className="h-4 w-4" />
					</Button>
				</li>
			))}
		</ul>
	);
}

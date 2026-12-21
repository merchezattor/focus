"use client";

import type { DragEndEvent } from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { GripVertical, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Sortable,
	SortableContent,
	SortableItem,
	SortableItemHandle,
} from "@/components/ui/sortable";
import type { Habit, HabitStreak } from "@/types";
import { HABIT_STATUS_OPTIONS } from "./HabitDialog";

interface HabitListProps {
	habits: Habit[];
	streaks: Record<string, HabitStreak>;
	onEdit: (habit: Habit) => void;
	onDelete: (habit: Habit) => void;
	/** The shown Habits in the order the user dragged them into. */
	onReorder: (habits: Habit[]) => void;
}

const statusLabel = (status: Habit["status"]) =>
	HABIT_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status;

export function HabitList({
	habits,
	streaks,
	onEdit,
	onDelete,
	onReorder,
}: HabitListProps) {
	// The drop is handled here, not through `Sortable`'s `onValueChange`: that
	// one skips any drag whose activator event was default-prevented, and the
	// keyboard sensor prevents the default of the key that starts a drag, so a
	// keyboard drag would never reorder. `onDragEnd` runs before that check.
	const handleDragEnd = ({ active, over }: DragEndEvent) => {
		if (!over || active.id === over.id) return;
		const from = habits.findIndex((h) => h.id === active.id);
		const to = habits.findIndex((h) => h.id === over.id);
		if (from < 0 || to < 0) return;
		onReorder(arrayMove(habits, from, to));
	};

	return (
		<Sortable
			value={habits}
			onDragEnd={handleDragEnd}
			getItemValue={(habit) => habit.id}
		>
			<SortableContent asChild>
				<ul className="divide-y rounded-lg border">
					{habits.map((habit) => (
						<SortableItem
							key={habit.id}
							value={habit.id}
							asChild
							className="bg-background"
						>
							<li
								data-testid="habit-row"
								className="flex items-center gap-3 p-3"
							>
								<SortableItemHandle asChild>
									<Button
										variant="ghost"
										size="icon"
										aria-label={`Reorder ${habit.title}`}
										className="shrink-0 cursor-grab"
									>
										<GripVertical className="h-4 w-4" />
									</Button>
								</SortableItemHandle>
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
						</SortableItem>
					))}
				</ul>
			</SortableContent>
		</Sortable>
	);
}

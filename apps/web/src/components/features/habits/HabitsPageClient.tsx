"use client";

import { IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import { SiteHeader } from "@/components/layout/site-header";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Goal, Habit, HabitStatus, HabitStreak } from "@/types";
import { DeleteHabitDialog } from "./DeleteHabitDialog";
import { HABIT_STATUS_OPTIONS, HabitDialog } from "./HabitDialog";
import { HabitList } from "./HabitList";

type StatusFilter = "all" | HabitStatus;

interface HabitsPageClientProps {
	habits: Habit[];
	goals: Goal[];
	streaks: Record<string, HabitStreak>;
}

export function HabitsPageClient({
	habits,
	goals,
	streaks,
}: HabitsPageClientProps) {
	const [filter, setFilter] = useState<StatusFilter>("all");
	const [dialogOpen, setDialogOpen] = useState(false);
	const [habitToEdit, setHabitToEdit] = useState<Habit | null>(null);
	const [habitToDelete, setHabitToDelete] = useState<Habit | null>(null);

	const visible =
		filter === "all" ? habits : habits.filter((h) => h.status === filter);

	const openCreate = () => {
		setHabitToEdit(null);
		setDialogOpen(true);
	};
	const openEdit = (habit: Habit) => {
		setHabitToEdit(habit);
		setDialogOpen(true);
	};

	return (
		<>
			<SiteHeader pageTitle="Habits" />
			<div className="mx-auto flex w-full max-w-4xl flex-1 flex-col p-4 md:p-6">
				<div className="mb-6 flex items-center justify-between">
					<h1 className="text-2xl font-bold">All Habits</h1>
					<Button onClick={openCreate} size="sm">
						<IconPlus className="mr-2 h-4 w-4" />
						Add Habit
					</Button>
				</div>

				<ToggleGroup
					type="single"
					variant="outline"
					size="sm"
					value={filter}
					onValueChange={(v) => v && setFilter(v as StatusFilter)}
					aria-label="Filter by status"
					className="mb-4"
				>
					<ToggleGroupItem value="all">All</ToggleGroupItem>
					{HABIT_STATUS_OPTIONS.map((o) => (
						<ToggleGroupItem key={o.value} value={o.value}>
							{o.label}
						</ToggleGroupItem>
					))}
				</ToggleGroup>

				{habits.length === 0 ? (
					<div className="rounded-lg border p-8 text-center text-muted-foreground">
						No habits yet
					</div>
				) : visible.length === 0 ? (
					<div className="rounded-lg border p-8 text-center text-muted-foreground">
						No habits match this filter
					</div>
				) : (
					<HabitList
						habits={visible}
						streaks={streaks}
						onEdit={openEdit}
						onDelete={setHabitToDelete}
					/>
				)}
			</div>

			<HabitDialog
				open={dialogOpen}
				onOpenChange={setDialogOpen}
				goals={goals}
				habitToEdit={habitToEdit}
			/>
			<DeleteHabitDialog
				habit={habitToDelete}
				checkInCount={
					habitToDelete ? (streaks[habitToDelete.id]?.checkInCount ?? 0) : 0
				}
				onOpenChange={(open) => {
					if (!open) setHabitToDelete(null);
				}}
			/>
		</>
	);
}

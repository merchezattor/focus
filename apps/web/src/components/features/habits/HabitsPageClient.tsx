"use client";

import { IconPlus } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { SiteHeader } from "@/components/layout/site-header";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
	HabitOrderOutOfDateError,
	mergeVisibleOrder,
	sendHabitOrder,
} from "@/lib/habit-order";
import { HABITS_QUERY_KEY, habitsQuery } from "@/lib/queries";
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
	const queryClient = useQueryClient();
	const [filter, setFilter] = useState<StatusFilter>("all");
	const [dialogOpen, setDialogOpen] = useState(false);
	const [habitToEdit, setHabitToEdit] = useState<Habit | null>(null);
	const [habitToDelete, setHabitToDelete] = useState<Habit | null>(null);

	const visible =
		filter === "all" ? habits : habits.filter((h) => h.status === filter);

	// Dragging saves the whole order, with the shown Habits in their new slots.
	// The shared query changes first, so Today and the calendar follow at once;
	// a failed save puts the old order back, and the refetch in `finally` makes
	// the server's order win either way (it also picks up a Habit made on
	// another device, which a 409 means). The list calls are `exact`: the
	// streaks and Check-ins queries share the ["habits"] prefix, and a reorder
	// changes neither. Only a 409 also refreshes the streaks, because then there
	// is a Habit this page had not heard of, with a streak it has not read.
	const reorder = async (dragged: Habit[]) => {
		const previous = habits;
		const full = mergeVisibleOrder(habits, dragged);
		const listKey = habitsQuery().queryKey;
		await queryClient.cancelQueries({ queryKey: listKey, exact: true });
		queryClient.setQueryData<Habit[]>(listKey, full);
		try {
			await sendHabitOrder(full.map((h) => h.id));
		} catch (error) {
			console.error(error);
			queryClient.setQueryData<Habit[]>(listKey, previous);
			if (error instanceof HabitOrderOutOfDateError) {
				toast.error("Your Habits changed elsewhere; order reloaded");
				void queryClient.invalidateQueries({
					queryKey: [...HABITS_QUERY_KEY, "streaks"],
				});
			} else {
				toast.error("Failed to reorder habits");
			}
		} finally {
			void queryClient.invalidateQueries({ queryKey: listKey, exact: true });
		}
	};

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
						onReorder={reorder}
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

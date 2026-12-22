"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { reportCheckInFailure, sendCheckIn } from "@/lib/check-ins";
import { toLocalDateString } from "@/lib/local-date";
import { cn } from "@/lib/utils";
import type { Goal, Habit, HabitStreak } from "@/types";
import { HabitDialog } from "./HabitDialog";

interface HabitsGroupProps {
	habits: Habit[];
	streaks: Record<string, HabitStreak>;
	/** For the Goal select of the Edit Habit dialog. */
	goals: Goal[];
}

interface RowState {
	checkedInToday: boolean;
	streak: number;
}

/** An optimistic state, and the server HabitStreak it was based on. */
interface Optimistic {
	base: HabitStreak | undefined;
	state: RowState;
}

const stateFrom = (streak: HabitStreak | undefined): RowState => ({
	checkedInToday: streak?.checkedInToday ?? false,
	streak: streak?.streak ?? 0,
});

/**
 * The Habits group of the Today task card: one task-like row per Working
 * Habit, in the given (stored) order. Ticking a row toggles today's Check-in.
 * Today only ever changes today's date, read from the device clock at the
 * moment of the tick. Clicking elsewhere on a row opens Edit Habit.
 */
export function HabitsGroup({ habits, streaks, goals }: HabitsGroupProps) {
	const router = useRouter();
	const headingId = useId();
	const working = habits.filter((h) => h.status === "working");
	const [optimistic, setOptimistic] = useState<Record<string, Optimistic>>({});
	const [busy, setBusy] = useState<Record<string, boolean>>({});
	const [editing, setEditing] = useState<Habit | null>(null);

	// An optimistic state only holds while the server data it was based on is
	// still current. Once `streaks[habit.id]` is a different object (a refetch
	// landed), the server's answer replaces it.
	const rowState = (habitId: string): RowState => {
		const entry = optimistic[habitId];
		return entry && entry.base === streaks[habitId]
			? entry.state
			: stateFrom(streaks[habitId]);
	};

	if (working.length === 0) return null;

	const checkedInCount = working.filter(
		(h) => rowState(h.id).checkedInToday,
	).length;

	const toggle = async (habit: Habit) => {
		const before = rowState(habit.id);
		const previous = optimistic[habit.id];
		const date = toLocalDateString();
		const checking = !before.checkedInToday;
		const after: RowState = {
			checkedInToday: checking,
			streak: Math.max(0, before.streak + (checking ? 1 : -1)),
		};

		setOptimistic((prev) => ({
			...prev,
			[habit.id]: { base: streaks[habit.id], state: after },
		}));
		setBusy((prev) => ({ ...prev, [habit.id]: true }));
		try {
			// Today's own date is also `today`: the server refuses dates after it.
			await sendCheckIn({ habitId: habit.id, date, today: date, checking });
			router.refresh();
		} catch (error) {
			setOptimistic((prev) => {
				const { [habit.id]: _failed, ...rest } = prev;
				return previous ? { ...rest, [habit.id]: previous } : rest;
			});
			reportCheckInFailure(error, checking);
		} finally {
			setBusy((prev) => ({ ...prev, [habit.id]: false }));
		}
	};

	return (
		<section
			aria-labelledby={headingId}
			data-testid="today-habits-group"
			className="space-y-3"
		>
			<h2 id={headingId} className="mb-4 border-b px-1 pb-2 text-sm font-bold">
				{`Habits ${checkedInCount}/${working.length}`}
			</h2>
			<div className="space-y-3">
				{working.map((habit) => (
					<HabitRow
						key={habit.id}
						habit={habit}
						state={rowState(habit.id)}
						busy={busy[habit.id] ?? false}
						onToggle={() => toggle(habit)}
						onEdit={() => setEditing(habit)}
					/>
				))}
			</div>
			<HabitDialog
				open={editing !== null}
				onOpenChange={(open) => {
					if (!open) setEditing(null);
				}}
				goals={goals}
				habitToEdit={editing}
			/>
		</section>
	);
}

interface HabitRowProps {
	habit: Habit;
	state: RowState;
	busy: boolean;
	onToggle: () => void;
	onEdit: () => void;
}

/** Looks like a task row of the other groups (`TaskItem`). */
function HabitRow({ habit, state, busy, onToggle, onEdit }: HabitRowProps) {
	return (
		<div
			data-testid="habit-row"
			className="group flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-all hover:bg-accent/50"
			onClick={onEdit}
		>
			<Checkbox
				aria-label={`Check in ${habit.title} today`}
				checked={state.checkedInToday}
				disabled={busy}
				onCheckedChange={onToggle}
				onClick={(e) => e.stopPropagation()}
				className="h-5 w-5 rounded-full border-2"
			/>
			<div className="min-w-0 flex-1">
				<div
					className={cn(
						"flex items-center gap-2 text-sm font-medium",
						state.checkedInToday && "text-muted-foreground",
					)}
				>
					<span aria-hidden="true">{habit.emoji}</span>
					<span
						data-testid="habit-title"
						className={cn(
							"line-clamp-1",
							state.checkedInToday && "line-through",
						)}
					>
						{habit.title}
					</span>
				</div>
				{habit.description && (
					<p
						data-testid="habit-description"
						title={habit.description}
						className="mt-0.5 truncate text-xs text-muted-foreground"
					>
						{habit.description}
					</p>
				)}
			</div>
			<StreakChip streak={state.streak} checkedInToday={state.checkedInToday} />
		</div>
	);
}

/**
 * The Streak, as a nudge. Grey and outlined until today's Check-in, orange
 * (filled) after it. A Streak of zero says `Start`, never `🔥 0`.
 */
function StreakChip({
	streak,
	checkedInToday,
}: {
	streak: number;
	checkedInToday: boolean;
}) {
	return (
		<Badge
			data-testid="streak-chip"
			data-state={checkedInToday ? "checked-in" : "pending"}
			variant="outline"
			className={cn(
				"shrink-0",
				checkedInToday
					? "border-transparent bg-orange-500 text-white"
					: "text-muted-foreground",
			)}
		>
			{streak > 0 ? `🔥 ${streak}` : "Start"}
		</Badge>
	);
}

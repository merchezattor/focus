"use client";

import { format, parseISO } from "date-fns";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { reportCheckInFailure, sendCheckIn } from "@/lib/check-ins";
import { toLocalDateString } from "@/lib/local-date";
import { cn } from "@/lib/utils";
import { vacationOn } from "@/lib/vacations";
import type { Goal, Habit, HabitStreak, Vacation } from "@/types";
import { HabitDialog } from "./HabitDialog";

interface HabitsGroupProps {
	habits: Habit[];
	streaks: Record<string, HabitStreak>;
	/**
	 * Undefined while the Goals load, or when they failed to load. Edit Habit
	 * then stays closed: it would show an empty Goal select for a Habit that
	 * has a Goal. Check-in does not need Goals.
	 */
	goals?: Goal[];
	/**
	 * Undefined while the Vacations load, or when they failed to load: no chip
	 * then. It never hides or changes a row.
	 */
	vacations?: Vacation[];
}

interface RowState {
	checkedInToday: boolean;
	streak: number;
}

interface OptimisticRow {
	base: HabitStreak | undefined;
	state: RowState;
}

const stateFrom = (streak: HabitStreak | undefined): RowState => ({
	checkedInToday: streak?.checkedInToday ?? false,
	streak: streak?.streak ?? 0,
});

export function HabitsGroup({
	habits,
	streaks,
	goals,
	vacations,
}: HabitsGroupProps) {
	const router = useRouter();
	const headingId = useId();
	const working = habits.filter((h) => h.status === "working");
	const [optimistic, setOptimistic] = useState<Record<string, OptimisticRow>>(
		{},
	);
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

	// The device's clock decides the local date, as for a Check-in.
	const vacation = vacationOn(vacations ?? [], toLocalDateString());

	const checkedInCount = working.filter(
		(h) => rowState(h.id).checkedInToday,
	).length;

	const toggle = async (habit: Habit) => {
		const before = rowState(habit.id);
		const previous = optimistic[habit.id];
		// Read at the moment of the tick: the device's clock decides the local date.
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
			<div className="mb-4 flex items-center justify-between gap-2 border-b px-1 pb-2">
				<h2 id={headingId} className="text-sm font-bold">
					{`Habits ${checkedInCount}/${working.length}`}
				</h2>
				{vacation && (
					// Display only: Vacations are managed over MCP (ADR 0009).
					<Badge
						data-testid="vacation-chip"
						variant="outline"
						className="shrink-0 text-muted-foreground"
					>
						{`🏖️ Vacation until ${format(parseISO(vacation.endDate), "MMM d")}`}
					</Badge>
				)}
			</div>
			<div className="space-y-3">
				{working.map((habit) => (
					<HabitRow
						key={habit.id}
						habit={habit}
						state={rowState(habit.id)}
						busy={busy[habit.id] ?? false}
						onToggle={() => toggle(habit)}
						onEdit={goals ? () => setEditing(habit) : undefined}
					/>
				))}
			</div>
			<HabitDialog
				open={editing !== null}
				onOpenChange={(open) => {
					if (!open) setEditing(null);
				}}
				goals={goals ?? []}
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
	/** Undefined while Edit Habit is unavailable: the row is not clickable then. */
	onEdit?: () => void;
}

function HabitRow({ habit, state, busy, onToggle, onEdit }: HabitRowProps) {
	return (
		<div
			data-testid="habit-row"
			className={cn(
				"group flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-all",
				onEdit && "cursor-pointer hover:bg-accent/50",
			)}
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
			<StreakChip state={state} />
		</div>
	);
}

function StreakChip({ state }: { state: RowState }) {
	return (
		<Badge
			data-testid="streak-chip"
			data-state={state.checkedInToday ? "checked-in" : "pending"}
			variant="outline"
			className={cn(
				"shrink-0",
				state.checkedInToday
					? "border-transparent bg-orange-500 text-white"
					: "text-muted-foreground",
			)}
		>
			{state.streak > 0 ? `🔥 ${state.streak}` : "Start"}
		</Badge>
	);
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { toLocalDateString } from "@/lib/local-date";
import type { Habit, HabitStreak } from "@/types";

interface HabitChipsProps {
	habits: Habit[];
	streaks: Record<string, HabitStreak>;
}

interface ChipState {
	checkedInToday: boolean;
	streak: number;
}

/** An optimistic state, and the server HabitStreak it was based on. */
interface Optimistic {
	base: HabitStreak | undefined;
	state: ChipState;
}

const stateFrom = (streak: HabitStreak | undefined): ChipState => ({
	checkedInToday: streak?.checkedInToday ?? false,
	streak: streak?.streak ?? 0,
});

/**
 * One chip per Working Habit, in the given (stored) order. Tapping a chip
 * toggles today's Check-in. Today only ever changes today's date, read from
 * the device clock at the moment of the tap.
 */
export function HabitChips({ habits, streaks }: HabitChipsProps) {
	const router = useRouter();
	const working = habits.filter((h) => h.status === "working");
	const [optimistic, setOptimistic] = useState<Record<string, Optimistic>>({});
	const [busy, setBusy] = useState<Record<string, boolean>>({});

	// An optimistic state only holds while the server data it was based on is
	// still current. Once `streaks[habit.id]` is a different object (a refetch
	// landed), the server's answer replaces it.
	const chipState = (habitId: string): ChipState => {
		const entry = optimistic[habitId];
		return entry && entry.base === streaks[habitId]
			? entry.state
			: stateFrom(streaks[habitId]);
	};

	if (working.length === 0) return null;

	const toggle = async (habit: Habit) => {
		const before = chipState(habit.id);
		const previous = optimistic[habit.id];
		const date = toLocalDateString();
		const checking = !before.checkedInToday;
		const after: ChipState = {
			checkedInToday: checking,
			streak: Math.max(0, before.streak + (checking ? 1 : -1)),
		};

		setOptimistic((prev) => ({
			...prev,
			[habit.id]: { base: streaks[habit.id], state: after },
		}));
		setBusy((prev) => ({ ...prev, [habit.id]: true }));
		try {
			const res = checking
				? await fetch("/api/habits/check-ins", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						// Today's own date is also `today`: the server refuses dates after it.
						body: JSON.stringify({ habitId: habit.id, date, today: date }),
					})
				: await fetch(
						`/api/habits/check-ins?habitId=${encodeURIComponent(habit.id)}&date=${date}&today=${date}`,
						{ method: "DELETE" },
					);
			if (!res.ok) throw new Error("Check-in request failed");
			router.refresh();
		} catch (error) {
			console.error(error);
			setOptimistic((prev) => {
				const { [habit.id]: _failed, ...rest } = prev;
				return previous ? { ...rest, [habit.id]: previous } : rest;
			});
			toast.error(
				checking ? "Failed to save Check-in" : "Failed to undo Check-in",
			);
		} finally {
			setBusy((prev) => ({ ...prev, [habit.id]: false }));
		}
	};

	return (
		<div
			role="group"
			aria-label="Habits"
			data-testid="habit-chips"
			className="flex flex-wrap gap-2"
		>
			{working.map((habit) => {
				const state = chipState(habit.id);
				return (
					<Button
						key={habit.id}
						type="button"
						size="sm"
						variant={state.checkedInToday ? "secondary" : "outline"}
						aria-pressed={state.checkedInToday}
						data-state={state.checkedInToday ? "checked-in" : "pending"}
						disabled={busy[habit.id]}
						onClick={() => toggle(habit)}
						className={state.checkedInToday ? "" : "text-muted-foreground"}
					>
						{`${habit.emoji} ${habit.title} · ${state.streak}`}
					</Button>
				);
			})}
		</div>
	);
}

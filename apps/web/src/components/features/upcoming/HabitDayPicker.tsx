"use client";

import { isAfterToday } from "@focus/core/local-dates";
import { format } from "date-fns";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { toLocalDateString } from "@/lib/local-date";
import type { Habit } from "@/types";

interface HabitDayPickerProps {
	/** The calendar day this cell stands for. */
	date: Date;
	/** Every Habit of the user, in stored order, whatever its status. */
	habits: Habit[];
	/** The Habits with a Check-in on this day. */
	checkedHabitIds: ReadonlySet<string>;
	/**
	 * Set one Check-in. `date` is this day and `today` the device's local date
	 * at the moment of the tap, which the server judges `date` against.
	 */
	onToggle: (
		habit: Habit,
		date: string,
		today: string,
		checked: boolean,
	) => Promise<void>;
}

/**
 * One day of the calendar for Habits: the emoji of the Habits checked in that
 * day on one line, and a picker to toggle each Habit's Check-in for the day.
 * Past days and today are offered, also from before a Habit existed. A day
 * after today is not (the server refuses it too).
 */
export function HabitDayPicker({
	date,
	habits,
	checkedHabitIds,
	onToggle,
}: HabitDayPickerProps) {
	const [busy, setBusy] = useState<Record<string, boolean>>({});
	if (habits.length === 0) return null;

	const dateString = toLocalDateString(date);
	const strip = habits
		.filter((habit) => checkedHabitIds.has(habit.id))
		.map((habit) => habit.emoji)
		.join("");

	if (isAfterToday(dateString, toLocalDateString())) {
		return strip ? <HabitStrip>{strip}</HabitStrip> : null;
	}

	const toggle = async (habit: Habit) => {
		setBusy((prev) => ({ ...prev, [habit.id]: true }));
		try {
			await onToggle(
				habit,
				dateString,
				toLocalDateString(),
				!checkedHabitIds.has(habit.id),
			);
		} finally {
			setBusy((prev) => ({ ...prev, [habit.id]: false }));
		}
	};

	return (
		<Popover>
			<PopoverTrigger asChild>
				<button
					type="button"
					aria-label={`Habits on ${format(date, "PPP")}`}
					className="block min-h-5 w-full cursor-pointer rounded-sm text-left hover:bg-accent"
				>
					<HabitStrip>{strip}</HabitStrip>
				</button>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-64 p-2">
				<p className="px-2 pb-2 font-medium text-xs">
					{format(date, "EEEE, PPP")}
				</p>
				<div className="flex flex-col gap-1">
					{habits.map((habit) => {
						const checked = checkedHabitIds.has(habit.id);
						return (
							<Button
								key={habit.id}
								type="button"
								size="sm"
								variant={checked ? "secondary" : "outline"}
								aria-pressed={checked}
								disabled={busy[habit.id]}
								onClick={() => toggle(habit)}
								className="justify-start"
							>
								{`${habit.emoji} ${habit.title}`}
								{habit.status !== "working" && (
									<span className="ml-auto text-muted-foreground text-xs">
										{habit.status}
									</span>
								)}
							</Button>
						);
					})}
				</div>
			</PopoverContent>
		</Popover>
	);
}

/** One line that never wraps, so the strip cannot crowd out the day's items. */
function HabitStrip({ children }: { children: string }) {
	return (
		<span
			aria-hidden="true"
			className="block truncate whitespace-nowrap text-[11px] leading-5"
		>
			{children}
		</span>
	);
}

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useSetAtom } from "jotai";
import { Check, Flag, Trash } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { EditTaskDialog } from "@/components/features/tasks/EditTaskDialog";
import {
	CalendarBody,
	CalendarDate,
	CalendarDatePagination,
	CalendarDatePicker,
	CalendarHeader,
	CalendarItem,
	CalendarMonthPicker,
	CalendarProvider,
	CalendarYearPicker,
	type Feature,
	useCalendarMonth,
	useCalendarYear,
} from "@/components/ui/calendar-full";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuRadioGroup,
	ContextMenuRadioItem,
	ContextMenuSeparator,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { milestoneToEditAtom } from "@/lib/atoms";
import { reportCheckInFailure, sendCheckIn } from "@/lib/check-ins";
import { toLocalDateString } from "@/lib/local-date";
import { PRIORITY_BG_CLASSES, PRIORITY_COLORS } from "@/lib/priority-colors";
import { HABITS_QUERY_KEY, habitCheckInsQuery } from "@/lib/queries";
import { vacationOn } from "@/lib/vacations";
import type {
	Habit,
	HabitCheckIn,
	MilestoneWithLinks,
	Project,
	Task,
	Vacation,
} from "@/types";
import { HabitDayPicker } from "./HabitDayPicker";

const NO_HABITS: ReadonlySet<string> = new Set();

/** `checkIns` with the Check-in of `habitId` on `date` present or absent. */
function withCheckIn(
	checkIns: HabitCheckIn[] | undefined,
	habitId: string,
	date: string,
	present: boolean,
): HabitCheckIn[] {
	const others = (checkIns ?? []).filter(
		(c) => !(c.habitId === habitId && c.date === date),
	);
	return present ? [...others, { habitId, date }] : others;
}

/**
 * 🏖️ on a day inside a Vacation (ADR 0009). Display only, and outside the
 * Habit picker so it also shows on future days and days with no Habits.
 */
function VacationMarker({ date }: { date: Date }) {
	return (
		<span
			role="img"
			aria-label={`Vacation on ${format(date, "PPP")}`}
			data-testid="vacation-marker"
			className="shrink-0 text-[11px] leading-5"
		>
			🏖️
		</span>
	);
}

export function UpcomingClient({
	tasks,
	projects,
	milestones,
	habits,
	vacations,
}: {
	tasks: Task[];
	projects: Project[];
	milestones: MilestoneWithLinks[];
	habits: Habit[];
	vacations: Vacation[];
}) {
	const router = useRouter();
	const queryClient = useQueryClient();
	const [editingTask, setEditingTask] = useState<Task | null>(null);
	const setMilestoneToEdit = useSetAtom(milestoneToEditAtom);

	// Check-ins are read for the visible month only.
	const [month] = useCalendarMonth();
	const [year] = useCalendarYear();
	const rangeStart = toLocalDateString(new Date(year, month, 1));
	const rangeEnd = toLocalDateString(new Date(year, month + 1, 0));
	const checkInsQuery = habitCheckInsQuery(rangeStart, rangeEnd);
	const { data: checkIns } = useQuery(checkInsQuery);

	const checkedByDate = useMemo(() => {
		const byDate = new Map<string, Set<string>>();
		for (const { habitId, date } of checkIns ?? []) {
			const ids = byDate.get(date) ?? new Set<string>();
			ids.add(habitId);
			byDate.set(date, ids);
		}
		return byDate;
	}, [checkIns]);

	const toggleCheckIn = async (
		habit: Habit,
		date: string,
		today: string,
		checking: boolean,
	) => {
		const key = checkInsQuery.queryKey;
		// A refetch from an earlier toggle may still be in flight. It would land
		// after this optimistic update and wipe it, so cancel it first.
		await queryClient.cancelQueries({ queryKey: key });
		queryClient.setQueryData<HabitCheckIn[]>(key, (old) =>
			withCheckIn(old, habit.id, date, checking),
		);
		try {
			await sendCheckIn({ habitId: habit.id, date, today, checking });
		} catch (error) {
			queryClient.setQueryData<HabitCheckIn[]>(key, (old) =>
				withCheckIn(old, habit.id, date, !checking),
			);
			reportCheckInFailure(error, checking);
		} finally {
			// A Check-in changes the Streaks that Today's chips and the Habits page
			// show, so refetch every Habit query: Check-ins, Streaks and Habits.
			void queryClient.invalidateQueries({ queryKey: HABITS_QUERY_KEY });
		}
	};

	const features: Feature[] = useMemo(() => {
		const taskFeatures = tasks
			.filter((t) => t.status !== "done" && (t.planDate || t.dueDate))
			.map((t) => ({
				id: t.id,
				name: t.title,
				startAt: new Date(t.planDate || t.dueDate!),
				endAt: new Date(t.planDate || t.dueDate!),
				kind: "task" as const,
				description: t.description,
				dateLabel: `${t.planDate ? "Planned" : "Due"} ${format(new Date(t.planDate || t.dueDate!), "PPP")}`,
				metaLabel: `Task ${t.priority.toUpperCase()}`,
				status: {
					id: t.priority,
					name: t.priority,
					color:
						PRIORITY_COLORS[t.priority as keyof typeof PRIORITY_COLORS] ||
						PRIORITY_COLORS.p4,
				},
			}));

		const milestoneFeatures = milestones.map((milestone) => ({
			id: milestone.id,
			name: milestone.title,
			startAt: new Date(milestone.targetDate),
			endAt: new Date(milestone.targetDate),
			kind: "milestone" as const,
			description: milestone.description,
			dateLabel: `Target ${format(new Date(milestone.targetDate), "PPP")}`,
			metaLabel: "Milestone",
			status: {
				id: "milestone",
				name: "milestone",
				color: "#d97706",
			},
		}));

		return [...taskFeatures, ...milestoneFeatures];
	}, [milestones, tasks]);

	const handleTaskClick = (taskId: string) => {
		const task = tasks.find((t) => t.id === taskId);
		if (task) {
			setEditingTask(task);
		}
	};

	const handleMilestoneClick = (milestoneId: string) => {
		const milestone = milestones.find((item) => item.id === milestoneId);
		if (milestone) {
			setMilestoneToEdit(milestone);
		}
	};

	const handleTaskUpdated = () => {
		router.refresh();
	};

	const handleComplete = async (taskId: string) => {
		try {
			await fetch(`/api/tasks/${taskId}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: "done" }),
			});
			router.refresh();
		} catch (error) {
			console.error("Failed to complete task:", error);
		}
	};

	const handleSetPriority = async (taskId: string, priority: string) => {
		try {
			await fetch(`/api/tasks/${taskId}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ priority }),
			});
			router.refresh();
		} catch (error) {
			console.error("Failed to update priority:", error);
		}
	};

	const handleDelete = async (taskId: string) => {
		if (!confirm("Are you sure you want to delete this task?")) return;
		try {
			await fetch(`/api/tasks/${taskId}`, {
				method: "DELETE",
			});
			router.refresh();
		} catch (error) {
			console.error("Failed to delete task:", error);
		}
	};

	return (
		<div className="h-full w-full flex flex-col">
			<CalendarProvider
				className="flex-1 border rounded-lg overflow-hidden bg-background shadow-sm"
				startDay={1} // 1 = Monday
			>
				<CalendarDate>
					<CalendarDatePicker>
						<CalendarMonthPicker />
						<CalendarYearPicker start={2024} end={2030} />
					</CalendarDatePicker>
					<CalendarDatePagination />
				</CalendarDate>
				<CalendarHeader />
				<CalendarBody
					features={features}
					renderDay={(date) => {
						const dateString = toLocalDateString(date);
						const picker = (
							<HabitDayPicker
								date={date}
								habits={habits}
								checkedHabitIds={checkedByDate.get(dateString) ?? NO_HABITS}
								onToggle={toggleCheckIn}
							/>
						);
						if (!vacationOn(vacations, dateString)) return picker;
						// One row that never wraps: the marker keeps its width and the
						// strip, which cuts to one line, gives up the room for it.
						return (
							<div className="flex min-w-0 items-start">
								<VacationMarker date={date} />
								<div className="min-w-0 flex-1">{picker}</div>
							</div>
						);
					}}
				>
					{({ feature }) =>
						feature.kind === "milestone" ? (
							<CalendarItem
								key={feature.id}
								feature={feature}
								onClick={() => handleMilestoneClick(feature.id)}
								className="pl-1"
							/>
						) : (
							<ContextMenu key={feature.id}>
								<ContextMenuTrigger>
									<CalendarItem
										feature={feature}
										onClick={() => handleTaskClick(feature.id)}
									/>
								</ContextMenuTrigger>
								<ContextMenuContent className="w-64">
									<ContextMenuItem
										inset
										onClick={() => handleComplete(feature.id)}
									>
										<Check className="mr-2 h-4 w-4" />
										Complete Task
									</ContextMenuItem>
									<ContextMenuSeparator />
									<ContextMenuSub>
										<ContextMenuSubTrigger inset>
											<Flag className="mr-2 h-4 w-4" />
											Priority
										</ContextMenuSubTrigger>
										<ContextMenuSubContent className="w-48">
											<ContextMenuRadioGroup value={feature.status.name}>
												<ContextMenuRadioItem
													value="p1"
													onClick={() => handleSetPriority(feature.id, "p1")}
												>
													<span
														className={`mr-2 flex h-2 w-2 rounded-full ${PRIORITY_BG_CLASSES.p1}`}
													/>
													Priority 1
												</ContextMenuRadioItem>
												<ContextMenuRadioItem
													value="p2"
													onClick={() => handleSetPriority(feature.id, "p2")}
												>
													<span
														className={`mr-2 flex h-2 w-2 rounded-full ${PRIORITY_BG_CLASSES.p2}`}
													/>
													Priority 2
												</ContextMenuRadioItem>
												<ContextMenuRadioItem
													value="p3"
													onClick={() => handleSetPriority(feature.id, "p3")}
												>
													<span
														className={`mr-2 flex h-2 w-2 rounded-full ${PRIORITY_BG_CLASSES.p3}`}
													/>
													Priority 3
												</ContextMenuRadioItem>
												<ContextMenuRadioItem
													value="p4"
													onClick={() => handleSetPriority(feature.id, "p4")}
												>
													<span
														className={`mr-2 flex h-2 w-2 rounded-full ${PRIORITY_BG_CLASSES.p4}`}
													/>
													Priority 4
												</ContextMenuRadioItem>
											</ContextMenuRadioGroup>
										</ContextMenuSubContent>
									</ContextMenuSub>
									<ContextMenuSeparator />
									<ContextMenuItem
										inset
										onClick={() => handleDelete(feature.id)}
										className="text-destructive focus:text-destructive"
									>
										<Trash className="mr-2 h-4 w-4" />
										Delete Task
									</ContextMenuItem>
								</ContextMenuContent>
							</ContextMenu>
						)
					}
				</CalendarBody>
			</CalendarProvider>

			{editingTask && (
				<EditTaskDialog
					task={editingTask}
					projects={projects}
					onTaskUpdated={handleTaskUpdated}
					open={true}
					onOpenChange={(open) => !open && setEditingTask(null)}
					trigger={null}
				/>
			)}
		</div>
	);
}

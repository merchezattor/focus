import { and, asc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { getDb } from "../db";
import {
	habitCheckIns,
	habitFreezePeriods,
	habits,
	vacations,
} from "../db/schema";
import type {
	HabitCheckIn,
	HabitFreezePeriod,
	HabitStreak,
} from "../types/habit";
import { type ActorType, logAction } from "./actions";
import { HabitNotFoundError } from "./habits";
import { isAfterToday } from "./local-dates";
import { computeStreak, streakForStatus } from "./streaks";

/**
 * Check-ins take an explicit local date (YYYY-MM-DD) and the client's local
 * `today`. The server never uses its own clock or timezone for either
 * (ADR 0006). Any past date is accepted, also one before the Habit existed
 * and one inside a Freeze period; a date after `today` is refused. The rule
 * lives here, in `isAfterToday`, so every caller (API, a later MCP tool)
 * gets it.
 */

/** A Check-in was asked for a date after the client's local today. */
export class FutureCheckInDateError extends Error {
	constructor() {
		super("A Check-in cannot be made or undone for a future date");
		this.name = "FutureCheckInDateError";
	}
}

/** The date of a Check-in, and the client's local today to judge it by. */
export interface CheckInDate {
	date: string;
	today: string;
}

/**
 * Mark the Habit as practised on `date`. A repeat is a no-op: the unique
 * (habit_id, date) index decides, and nothing is logged for a repeat.
 */
export async function checkIn(
	habitId: string,
	{ date, today }: CheckInDate,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<{ created: boolean }> {
	if (isAfterToday(date, today)) throw new FutureCheckInDateError();
	const { habit, created } = await getDb().transaction(async (tx) => {
		const [habit] = await tx
			.select({ id: habits.id, title: habits.title })
			.from(habits)
			.where(and(eq(habits.id, habitId), eq(habits.userId, userId)))
			.limit(1);
		if (!habit) throw new HabitNotFoundError();

		const inserted = await tx
			.insert(habitCheckIns)
			.values({ id: crypto.randomUUID(), habitId, userId, date })
			.onConflictDoNothing({
				target: [habitCheckIns.habitId, habitCheckIns.date],
			})
			.returning({ id: habitCheckIns.id });
		return { habit, created: inserted.length > 0 };
	});

	if (created) {
		logAction({
			entityId: habitId,
			entityType: "habit",
			actorId: userId,
			actorType,
			actionType: "check_in",
			changes: { date },
			metadata: { title: habit.title, tokenName },
			userId,
		});
	}
	return { created };
}

/** Undo the Check-in on `date`. Undoing a date with no Check-in is a no-op. */
export async function undoCheckIn(
	habitId: string,
	{ date, today }: CheckInDate,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<{ removed: boolean }> {
	if (isAfterToday(date, today)) throw new FutureCheckInDateError();
	const { habit, removed } = await getDb().transaction(async (tx) => {
		const [habit] = await tx
			.select({ id: habits.id, title: habits.title })
			.from(habits)
			.where(and(eq(habits.id, habitId), eq(habits.userId, userId)))
			.limit(1);
		if (!habit) throw new HabitNotFoundError();

		const deleted = await tx
			.delete(habitCheckIns)
			.where(
				and(
					eq(habitCheckIns.habitId, habitId),
					eq(habitCheckIns.userId, userId),
					eq(habitCheckIns.date, date),
				),
			)
			.returning({ id: habitCheckIns.id });
		return { habit, removed: deleted.length > 0 };
	});

	if (removed) {
		logAction({
			entityId: habitId,
			entityType: "habit",
			actorId: userId,
			actorType,
			actionType: "undo_check_in",
			changes: { date },
			metadata: { title: habit.title, tokenName },
			userId,
		});
	}
	return { removed };
}

/**
 * The user's Check-ins from `from` to `to` (local dates, both included), for
 * every Habit whatever its status: history is honest, so Frozen and Archived
 * Habits keep their Check-ins on the calendar. `habitIds` narrows it to those
 * Habits; an empty list reads nothing.
 */
export async function readCheckIns(
	userId: string,
	{ from, to }: { from: string; to: string },
	habitIds?: string[],
): Promise<HabitCheckIn[]> {
	if (habitIds && habitIds.length === 0) return [];
	return getDb()
		.select({ habitId: habitCheckIns.habitId, date: habitCheckIns.date })
		.from(habitCheckIns)
		.where(
			and(
				eq(habitCheckIns.userId, userId),
				gte(habitCheckIns.date, from),
				lte(habitCheckIns.date, to),
				habitIds ? inArray(habitCheckIns.habitId, habitIds) : undefined,
			),
		)
		.orderBy(asc(habitCheckIns.date), asc(habitCheckIns.habitId));
}

/**
 * The user's Freeze periods that overlap `from`..`to` (local dates, both
 * included), open ones too. A read only: Freeze periods are written by
 * `updateHabit` alone (ADR 0006). `habitIds` narrows it to those Habits.
 */
export async function readFreezePeriods(
	userId: string,
	{ from, to }: { from: string; to: string },
	habitIds?: string[],
): Promise<HabitFreezePeriod[]> {
	if (habitIds && habitIds.length === 0) return [];
	return getDb()
		.select({
			habitId: habitFreezePeriods.habitId,
			startDate: habitFreezePeriods.startDate,
			endDate: habitFreezePeriods.endDate,
		})
		.from(habitFreezePeriods)
		.where(
			and(
				eq(habitFreezePeriods.userId, userId),
				lte(habitFreezePeriods.startDate, to),
				or(
					isNull(habitFreezePeriods.endDate),
					gte(habitFreezePeriods.endDate, from),
				),
				habitIds ? inArray(habitFreezePeriods.habitId, habitIds) : undefined,
			),
		)
		.orderBy(asc(habitFreezePeriods.startDate));
}

/**
 * Streak, Longest streak and Check-in count for every Habit of the user.
 * `today` is the user's local date from the client. Streaks skip each Habit's
 * Freeze periods and every Vacation.
 */
export async function readHabitStreaks(
	userId: string,
	today: string,
): Promise<Record<string, HabitStreak>> {
	const db = getDb();
	const habitRows = await db
		.select({ id: habits.id, status: habits.status })
		.from(habits)
		.where(eq(habits.userId, userId));
	const checkInRows = await db
		.select({ habitId: habitCheckIns.habitId, date: habitCheckIns.date })
		.from(habitCheckIns)
		.where(eq(habitCheckIns.userId, userId));
	const freezeRows = await db
		.select({
			habitId: habitFreezePeriods.habitId,
			startDate: habitFreezePeriods.startDate,
			endDate: habitFreezePeriods.endDate,
		})
		.from(habitFreezePeriods)
		.where(eq(habitFreezePeriods.userId, userId));
	// A Vacation is not tied to a Habit (ADR 0009): the same list goes to every
	// Habit, also one created during it. Read on every call, so editing or
	// deleting a Vacation changes the next Streak.
	const vacationRows = await db
		.select({ startDate: vacations.startDate, endDate: vacations.endDate })
		.from(vacations)
		.where(eq(vacations.userId, userId));

	const datesByHabit = new Map<string, string[]>();
	for (const row of checkInRows) {
		const list = datesByHabit.get(row.habitId) ?? [];
		list.push(row.date);
		datesByHabit.set(row.habitId, list);
	}
	const freezeByHabit = new Map<
		string,
		Array<{ startDate: string; endDate: string | null }>
	>();
	for (const row of freezeRows) {
		const list = freezeByHabit.get(row.habitId) ?? [];
		list.push({ startDate: row.startDate, endDate: row.endDate });
		freezeByHabit.set(row.habitId, list);
	}

	const result: Record<string, HabitStreak> = {};
	for (const habit of habitRows) {
		const dates = datesByHabit.get(habit.id) ?? [];
		const summary = streakForStatus(
			habit.status,
			computeStreak({
				checkIns: dates,
				freezePeriods: freezeByHabit.get(habit.id) ?? [],
				vacations: vacationRows,
				today,
			}),
		);
		result[habit.id] = { ...summary, checkInCount: dates.length };
	}
	return result;
}

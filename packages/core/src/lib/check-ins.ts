import { and, eq } from "drizzle-orm";
import { getDb } from "../db";
import { habitCheckIns, habitFreezePeriods, habits } from "../db/schema";
import type { HabitStreak } from "../types/habit";
import { type ActorType, logAction } from "./actions";
import { HabitNotFoundError } from "./habits";
import { computeStreak, streakForStatus } from "./streaks";

/**
 * Check-ins take an explicit local date (YYYY-MM-DD) from the client. The
 * server never uses its own clock or timezone for it (ADR 0006), and it does
 * not limit the date, so past dates can be backfilled later.
 */

/**
 * Mark the Habit as practised on `date`. A repeat is a no-op: the unique
 * (habit_id, date) index decides, and nothing is logged for a repeat.
 */
export async function checkIn(
	habitId: string,
	date: string,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<{ created: boolean }> {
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
	date: string,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<{ removed: boolean }> {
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
 * Streak, Longest streak and Check-in count for every Habit of the user.
 * `today` is the user's local date from the client.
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
				today,
			}),
		);
		result[habit.id] = { ...summary, checkInCount: dates.length };
	}
	return result;
}

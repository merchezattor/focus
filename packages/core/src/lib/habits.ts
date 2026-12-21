import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "../db";
import { goals, habitCheckIns, habitFreezePeriods, habits } from "../db/schema";
import type { CreateHabitInput, Habit, UpdateHabitInput } from "../types/habit";
import { type ActorType, logAction } from "./actions";
import { freezeTransition } from "./freeze-periods";

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export class HabitNotFoundError extends Error {
	constructor() {
		super("Habit not found");
		this.name = "HabitNotFoundError";
	}
}

export class GoalNotFoundError extends Error {
	constructor() {
		super("Goal not found");
		this.name = "GoalNotFoundError";
	}
}

export class HabitOrderMismatchError extends Error {
	constructor() {
		super("Habit order is out of date");
		this.name = "HabitOrderMismatchError";
	}
}

function mapDbHabit(h: typeof habits.$inferSelect): Habit {
	return {
		id: h.id,
		title: h.title,
		description: h.description ?? undefined,
		emoji: h.emoji,
		status: h.status,
		goalId: h.goalId,
		orderNum: h.orderNum,
		createdAt: h.createdAt,
		updatedAt: h.updatedAt,
	};
}

/**
 * The FK only proves a Goal exists. A Habit may only link to the caller's own
 * Goal, so look it up by id AND owner.
 */
async function assertGoalOwned(tx: Tx, goalId: string, userId: string) {
	const found = await tx
		.select({ id: goals.id })
		.from(goals)
		.where(and(eq(goals.id, goalId), eq(goals.userId, userId)))
		.limit(1);
	if (found.length === 0) throw new GoalNotFoundError();
}

/**
 * The user's Habits in Habit order. The one place the order is defined: the
 * saved order first, then creation for Habits that share an order.
 */
async function selectHabitsInOrder(
	db: Db | Tx,
	userId: string,
): Promise<Habit[]> {
	const rows = await db
		.select()
		.from(habits)
		.where(eq(habits.userId, userId))
		.orderBy(asc(habits.orderNum), asc(habits.createdAt));
	return rows.map(mapDbHabit);
}

export function readHabits(userId: string): Promise<Habit[]> {
	return selectHabitsInOrder(getDb(), userId);
}

/**
 * Save the user's Habit order: `ids[i]` gets order `i`. `ids` must be exactly
 * the caller's Habits, so another user's id, an unknown id, a missing Habit or
 * a repeat all fail with nothing written. Every row is rewritten, which also
 * turns any older duplicate orders into 0..n-1.
 *
 * Not logged as an action: a reorder edits no Habit, and `action_type` has no
 * value for it.
 */
export async function reorderHabits(
	ids: string[],
	userId: string,
): Promise<Habit[]> {
	return getDb().transaction(async (tx) => {
		const owned = await tx
			.select({ id: habits.id })
			.from(habits)
			.where(eq(habits.userId, userId));
		const ownedIds = new Set(owned.map((h) => h.id));
		if (
			ids.length !== ownedIds.size ||
			new Set(ids).size !== ids.length ||
			!ids.every((id) => ownedIds.has(id))
		) {
			throw new HabitOrderMismatchError();
		}

		for (const [index, id] of ids.entries()) {
			await tx
				.update(habits)
				.set({ orderNum: index })
				.where(and(eq(habits.id, id), eq(habits.userId, userId)));
		}

		return selectHabitsInOrder(tx, userId);
	});
}

export async function createHabit(
	input: CreateHabitInput,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<Habit> {
	const habit = await getDb().transaction(async (tx) => {
		if (input.goalId) await assertGoalOwned(tx, input.goalId, userId);

		const [last] = await tx
			.select({
				max: sql<number>`coalesce(max(${habits.orderNum}), -1)`,
			})
			.from(habits)
			.where(eq(habits.userId, userId));

		const now = new Date();
		const [row] = await tx
			.insert(habits)
			.values({
				id: crypto.randomUUID(),
				userId,
				title: input.title,
				description: input.description,
				emoji: input.emoji,
				status: "working",
				goalId: input.goalId ?? null,
				orderNum: Number(last?.max ?? -1) + 1,
				createdAt: now,
				updatedAt: now,
			})
			.returning();
		return mapDbHabit(row);
	});

	logAction({
		entityId: habit.id,
		entityType: "habit",
		actorId: userId,
		actorType,
		actionType: "create",
		changes: {
			title: habit.title,
			emoji: habit.emoji,
			goalId: habit.goalId,
		},
		metadata: { title: habit.title, tokenName },
		userId,
	});

	return habit;
}

export async function updateHabit(
	id: string,
	updates: UpdateHabitInput,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<Habit> {
	const { localDate, ...fields } = updates;
	if (fields.status !== undefined && localDate === undefined) {
		throw new Error("localDate is required when status is set");
	}

	const habit = await getDb().transaction(async (tx) => {
		const [current] = await tx
			.select()
			.from(habits)
			.where(and(eq(habits.id, id), eq(habits.userId, userId)))
			.limit(1);
		if (!current) throw new HabitNotFoundError();

		if (typeof fields.goalId === "string") {
			await assertGoalOwned(tx, fields.goalId, userId);
		}

		const dbUpdates: Partial<typeof habits.$inferInsert> = {
			updatedAt: new Date(),
		};
		if (fields.title !== undefined) dbUpdates.title = fields.title;
		if (fields.emoji !== undefined) dbUpdates.emoji = fields.emoji;
		if (fields.description !== undefined)
			dbUpdates.description = fields.description;
		if (fields.goalId !== undefined) dbUpdates.goalId = fields.goalId;
		if (fields.status !== undefined) dbUpdates.status = fields.status;

		const [row] = await tx
			.update(habits)
			.set(dbUpdates)
			.where(and(eq(habits.id, id), eq(habits.userId, userId)))
			.returning();

		// Freeze period dates are the user's local dates from the client. The
		// server clock is never used for them.
		const transition = freezeTransition(current.status, fields.status);
		if (transition === "start" && localDate !== undefined) {
			await tx.insert(habitFreezePeriods).values({
				id: crypto.randomUUID(),
				habitId: id,
				userId,
				startDate: localDate,
				endDate: null,
			});
		} else if (transition === "end" && localDate !== undefined) {
			const [open] = await tx
				.select()
				.from(habitFreezePeriods)
				.where(
					and(
						eq(habitFreezePeriods.habitId, id),
						eq(habitFreezePeriods.userId, userId),
						isNull(habitFreezePeriods.endDate),
					),
				)
				.limit(1);
			if (open) {
				// A device timezone change can put today before the start date.
				const endDate = localDate < open.startDate ? open.startDate : localDate;
				await tx
					.update(habitFreezePeriods)
					.set({ endDate })
					.where(
						and(
							eq(habitFreezePeriods.id, open.id),
							eq(habitFreezePeriods.userId, userId),
						),
					);
			}
		}

		return mapDbHabit(row);
	});

	logAction({
		entityId: id,
		entityType: "habit",
		actorId: userId,
		actorType,
		actionType: "update",
		changes: fields,
		metadata: { title: habit.title, tokenName },
		userId,
	});

	return habit;
}

/**
 * Hard delete. The Habit's Check-ins are deleted first, in the same
 * transaction, so the count can be reported; the FK cascade removes its Freeze
 * periods.
 */
export async function deleteHabit(
	id: string,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<{ checkInsRemoved: number }> {
	const { title, checkInsRemoved } = await getDb().transaction(async (tx) => {
		const [habit] = await tx
			.select({ title: habits.title })
			.from(habits)
			.where(and(eq(habits.id, id), eq(habits.userId, userId)))
			.limit(1);
		if (!habit) throw new HabitNotFoundError();

		const removed = await tx
			.delete(habitCheckIns)
			.where(
				and(eq(habitCheckIns.habitId, id), eq(habitCheckIns.userId, userId)),
			)
			.returning({ id: habitCheckIns.id });
		await tx
			.delete(habits)
			.where(and(eq(habits.id, id), eq(habits.userId, userId)));
		return { title: habit.title, checkInsRemoved: removed.length };
	});

	logAction({
		entityId: id,
		entityType: "habit",
		actorId: userId,
		actorType,
		actionType: "delete",
		changes: { checkInsRemoved },
		metadata: { title, tokenName },
		userId,
	});

	return { checkInsRemoved };
}

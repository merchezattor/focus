import { and, asc, eq } from "drizzle-orm";
import { getDb } from "../db";
import { vacations } from "../db/schema";
import type {
	CreateVacationInput,
	UpdateVacationInput,
	Vacation,
} from "../types/vacation";
import { type ActorType, logAction } from "./actions";

/**
 * Vacations (ADR 0009): one date range, in the user's local calendar dates, that
 * every Habit's Streak skips. Dates are YYYY-MM-DD strings, which sort the
 * same as the days they name, so they are compared as strings. The server
 * never uses its clock for them, and any date, past or future, is allowed.
 */

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export class VacationNotFoundError extends Error {
	constructor() {
		super("Vacation not found");
		this.name = "VacationNotFoundError";
	}
}

export class VacationDatesError extends Error {
	constructor(startDate: string, endDate: string) {
		super(`endDate ${endDate} is before startDate ${startDate}`);
		this.name = "VacationDatesError";
	}
}

export class VacationOverlapError extends Error {
	constructor(public readonly existing: Vacation) {
		super(
			`The dates overlap the existing Vacation ${describeVacation(existing)}. ` +
				"Change that one, or pick dates that do not touch it: " +
				// No final period: a caller may append a sentence of its own.
				"a Vacation may start the day after another ends",
		);
		this.name = "VacationOverlapError";
	}
}

/** `"Chiang Mai" (2026-12-10 to 2026-12-20, id …)`; the dates alone when untitled. */
export function describeVacation(v: Vacation): string {
	const dates = `${v.startDate} to ${v.endDate}, id ${v.id}`;
	return v.title ? `"${v.title}" (${dates})` : `(${dates})`;
}

/** True when the range ends before it starts. Start equal to end is a one-day Vacation. */
function endsBeforeStart(startDate: string, endDate: string): boolean {
	return endDate < startDate;
}

/**
 * True when the Vacation shares a day with `from`..`to`, both ends included.
 * A missing bound is open. The one definition of overlap: the list read and the
 * overlap rule both use it, so adjacent ranges (one ends the day before the
 * next starts) never overlap.
 */
export function overlapsRange(
	v: { startDate: string; endDate: string },
	{ from, to }: { from?: string; to?: string },
): boolean {
	if (from !== undefined && v.endDate < from) return false;
	if (to !== undefined && v.startDate > to) return false;
	return true;
}

/** The first of `existing` that shares a day with the range, ignoring `exceptId`. */
export function findOverlappingVacation(
	range: { startDate: string; endDate: string },
	existing: Vacation[],
	exceptId?: string,
): Vacation | undefined {
	return existing.find(
		(v) =>
			v.id !== exceptId &&
			overlapsRange(v, { from: range.startDate, to: range.endDate }),
	);
}

function mapDbVacation(v: typeof vacations.$inferSelect): Vacation {
	return {
		id: v.id,
		title: v.title,
		startDate: v.startDate,
		endDate: v.endDate,
	};
}

/** Every Vacation of the user, by start date. Overlaps are refused, so the order is total. */
async function selectVacations(db: Db | Tx, userId: string) {
	const rows = await db
		.select()
		.from(vacations)
		.where(eq(vacations.userId, userId))
		.orderBy(asc(vacations.startDate));
	return rows.map(mapDbVacation);
}

/**
 * The user's Vacations that overlap `from`..`to` (both included, either may
 * be left out), ordered by start date. With no bounds, all of them.
 */
export async function readVacations(
	userId: string,
	range: { from?: string; to?: string } = {},
): Promise<Vacation[]> {
	const all = await selectVacations(getDb(), userId);
	return all.filter((v) => overlapsRange(v, range));
}

/** Throws when the range ends before it starts, or shares a day with another Vacation. */
function assertDatesInOrderAndNoOverlap(
	range: { startDate: string; endDate: string },
	existing: Vacation[],
	exceptId?: string,
) {
	if (endsBeforeStart(range.startDate, range.endDate)) {
		throw new VacationDatesError(range.startDate, range.endDate);
	}
	const clash = findOverlappingVacation(range, existing, exceptId);
	if (clash) throw new VacationOverlapError(clash);
}

export async function createVacation(
	input: CreateVacationInput,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<Vacation> {
	const vacation = await getDb().transaction(async (tx) => {
		assertDatesInOrderAndNoOverlap(input, await selectVacations(tx, userId));
		const now = new Date();
		const [row] = await tx
			.insert(vacations)
			.values({
				id: crypto.randomUUID(),
				userId,
				title: input.title ?? null,
				startDate: input.startDate,
				endDate: input.endDate,
				createdAt: now,
				updatedAt: now,
			})
			.returning();
		return mapDbVacation(row);
	});

	logAction({
		entityId: vacation.id,
		entityType: "vacation",
		actorId: userId,
		actorType,
		actionType: "create",
		changes: {
			title: vacation.title,
			startDate: vacation.startDate,
			endDate: vacation.endDate,
		},
		metadata: { title: vacation.title, tokenName },
		userId,
	});

	return vacation;
}

/**
 * Partial: an omitted field keeps its value, `title: null` clears the title.
 * The date and overlap rules apply to the resulting range. With no field
 * given it returns the current Vacation, writing and logging nothing.
 */
export async function updateVacation(
	id: string,
	updates: UpdateVacationInput,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<Vacation> {
	const { vacation, changed } = await getDb().transaction(async (tx) => {
		const all = await selectVacations(tx, userId);
		const current = all.find((v) => v.id === id);
		if (!current) throw new VacationNotFoundError();

		// Over the values, not named fields, so a field added to the input later
		// cannot count as "no change". `title: null` is a value: it clears.
		if (Object.values(updates).every((value) => value === undefined)) {
			return { vacation: current, changed: false };
		}

		const next = {
			title: updates.title === undefined ? current.title : updates.title,
			startDate: updates.startDate ?? current.startDate,
			endDate: updates.endDate ?? current.endDate,
		};
		assertDatesInOrderAndNoOverlap(next, all, id);

		const [row] = await tx
			.update(vacations)
			.set({ ...next, updatedAt: new Date() })
			.where(and(eq(vacations.id, id), eq(vacations.userId, userId)))
			.returning();
		return { vacation: mapDbVacation(row), changed: true };
	});
	if (!changed) return vacation;

	logAction({
		entityId: id,
		entityType: "vacation",
		actorId: userId,
		actorType,
		actionType: "update",
		changes: updates,
		metadata: { title: vacation.title, tokenName },
		userId,
	});

	return vacation;
}

export async function deleteVacation(
	id: string,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	const [removed] = await getDb()
		.delete(vacations)
		.where(and(eq(vacations.id, id), eq(vacations.userId, userId)))
		.returning();
	if (!removed) throw new VacationNotFoundError();

	logAction({
		entityId: id,
		entityType: "vacation",
		actorId: userId,
		actorType,
		actionType: "delete",
		changes: {
			startDate: removed.startDate,
			endDate: removed.endDate,
		},
		metadata: { title: removed.title, tokenName },
		userId,
	});
}

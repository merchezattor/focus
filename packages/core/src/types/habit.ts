import { z } from "zod";
import { daySpan, MAX_CHECK_IN_RANGE_DAYS } from "../lib/local-dates";

export const habitStatusSchema = z.enum(["working", "frozen", "archived"]);
export type HabitStatus = z.infer<typeof habitStatusSchema>;

const EMOJI_PART = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;

/** True when `value` is exactly one emoji (one user-perceived character). */
export function isSingleEmoji(value: string): boolean {
	const graphemes = [
		...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(
			value,
		),
	];
	return graphemes.length === 1 && EMOJI_PART.test(value);
}

const emojiSchema = z
	.string()
	.refine(isSingleEmoji, { message: "Emoji must be a single emoji" });

export const habitSchema = z.object({
	id: z.string().uuid(),
	title: z.string().min(1).max(100),
	description: z.string().optional(),
	emoji: emojiSchema,
	status: habitStatusSchema,
	goalId: z.string().uuid().nullable().optional(),
	orderNum: z.number().int(),
	createdAt: z.date().optional(),
	updatedAt: z.date().optional(),
});

export type Habit = z.infer<typeof habitSchema>;

/** A new Habit always starts Working, so there is no `status` here. */
export const createHabitInputSchema = z.object({
	title: z.string().trim().min(1).max(100),
	emoji: emojiSchema,
	description: z.string().max(2000).optional(),
	goalId: z.string().uuid().nullable().optional(),
});

export type CreateHabitInput = z.infer<typeof createHabitInputSchema>;

export const updateHabitInputSchema = z
	.object({
		title: z.string().trim().min(1).max(100).optional(),
		emoji: emojiSchema.optional(),
		description: z.string().max(2000).nullable().optional(),
		goalId: z.string().uuid().nullable().optional(),
		status: habitStatusSchema.optional(),
		/**
		 * The user's local date (YYYY-MM-DD) when the request was made. Required
		 * with `status`: Freeze periods start and end on the user's local date,
		 * never on the server's.
		 */
		localDate: z.iso.date().optional(),
	})
	.refine((v) => v.status === undefined || v.localDate !== undefined, {
		message: "localDate is required when status is set",
		path: ["localDate"],
	});

export type UpdateHabitInput = z.infer<typeof updateHabitInputSchema>;

/**
 * The user's whole Habit order: every Habit id, first to last. Sending all of
 * them keeps the write one atomic replacement, whatever a status filter hides.
 */
export const reorderHabitsInputSchema = z.object({
	ids: z
		.array(z.string().min(1))
		.min(1)
		.max(500)
		.refine((ids) => new Set(ids).size === ids.length, {
			message: "ids must not repeat a Habit",
		}),
});

export type ReorderHabitsInput = z.infer<typeof reorderHabitsInputSchema>;

/**
 * A Check-in is one Habit on one local date (YYYY-MM-DD) from the client.
 * `today` is the client's local date: the server refuses a `date` after it,
 * and never decides that from its own clock (ADR 0006).
 */
export const checkInInputSchema = z.object({
	habitId: z.string().min(1),
	date: z.iso.date(),
	today: z.iso.date(),
});

export type CheckInInput = z.infer<typeof checkInInputSchema>;

/** A bounded range of local dates, both ends included, for reading Check-ins. */
export const checkInRangeSchema = (maxDays: number) =>
	z
		.object({
			from: z.iso.date(),
			to: z.iso.date(),
		})
		.refine((v) => daySpan(v.from, v.to) >= 1, {
			message: "from must not be after to",
			path: ["to"],
		})
		.refine((v) => daySpan(v.from, v.to) <= maxDays, {
			message: `range must not exceed ${maxDays} days`,
			path: ["to"],
		});

/** The web calendar reads one grid at a time. */
export const checkInRangeQuerySchema = checkInRangeSchema(
	MAX_CHECK_IN_RANGE_DAYS,
);

export type CheckInRangeQuery = z.infer<typeof checkInRangeQuerySchema>;

/** One Freeze period of a Habit, as List Check-ins returns it. */
export interface HabitFreezePeriod {
	habitId: string;
	startDate: string;
	/** null means the Habit is still Frozen. */
	endDate: string | null;
}

/** One Check-in as the calendar reads it. */
export interface HabitCheckIn {
	habitId: string;
	date: string;
}

/** The user's local date. The server never computes it. */
export const streaksQuerySchema = z.object({
	today: z.iso.date(),
});

export interface HabitStreak {
	streak: number;
	longestStreak: number;
	checkedInToday: boolean;
	checkInCount: number;
}

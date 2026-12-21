import { z } from "zod";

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

/** A Check-in is one Habit on one local date (YYYY-MM-DD) from the client. */
export const checkInInputSchema = z.object({
	habitId: z.string().min(1),
	date: z.iso.date(),
});

export type CheckInInput = z.infer<typeof checkInInputSchema>;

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

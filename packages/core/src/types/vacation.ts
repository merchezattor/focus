import { z } from "zod";

/**
 * A Vacation: one date range, in the user's local calendar dates (YYYY-MM-DD),
 * that applies to every Habit at once (ADR 0009). This is the shape every
 * read and write returns.
 */
export interface Vacation {
	id: string;
	title: string | null;
	startDate: string;
	endDate: string;
}

const localDate = (name: string) =>
	z.iso.date({ error: `${name} is required as a local date YYYY-MM-DD` });

const titleSchema = z.string().trim().min(1).max(100);

/** `title: null` is no title, as in an update; both are stored as null. */
export const createVacationInputSchema = z.object({
	title: titleSchema.nullable().optional(),
	startDate: localDate("startDate"),
	endDate: localDate("endDate"),
});

export type CreateVacationInput = z.infer<typeof createVacationInputSchema>;

/** Partial: an omitted field keeps its value, `title: null` clears the title. */
export const updateVacationInputSchema = z.object({
	title: titleSchema.nullable().optional(),
	startDate: localDate("startDate").optional(),
	endDate: localDate("endDate").optional(),
});

export type UpdateVacationInput = z.infer<typeof updateVacationInputSchema>;

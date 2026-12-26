import { z } from "zod";
import {
	checkInRangeSchema,
	createHabitInputSchema,
	type Habit,
	type HabitStatus,
	habitStatusSchema,
	updateHabitInputSchema,
} from "../../../types/habit";
import {
	checkIn,
	FutureCheckInDateError,
	readCheckIns,
	readFreezePeriods,
	readHabitStreaks,
	undoCheckIn,
} from "../../check-ins";
import {
	createHabit,
	deleteHabit,
	GoalNotFoundError,
	HabitNotFoundError,
	readHabits,
	updateHabit,
} from "../../habits";
import { MAX_MCP_CHECK_IN_RANGE_DAYS } from "../../local-dates";
import { InvalidTimeZoneError, userTodayNow } from "../../user-time-zone";
import { readVacations } from "../../vacations";
import type { MCPResponse, MCPToolHandler } from "../types";

const DATES =
	"Dates are the user's local calendar dates, written YYYY-MM-DD. " +
	"Today is judged in the server's configured user timezone (FOCUS_TIMEZONE, default Asia/Bangkok).";

const localDate = (name: string) =>
	z.iso.date({ error: `${name} is required as a local date YYYY-MM-DD` });

const statusFilter = z
	.union([habitStatusSchema, z.array(habitStatusSchema)])
	.optional();

const habitIdSchema = z
	.string({ error: "habitId is required" })
	.min(1, "habitId is required")
	.describe("ID of the Habit.");

const listHabitsSchema = z.object({
	status: statusFilter.describe(
		"Only Habits with this status, or any of these statuses: working, frozen, archived. Omit to list every status.",
	),
	date: localDate("date")
		.optional()
		.describe(
			"A local date YYYY-MM-DD. When given, each Habit says in `checkedIn` whether it has a Check-in on that date. It does not change the date the Streak is computed for: that is always today in the server's user timezone.",
		),
});

const createHabitSchema = z.object({
	title: createHabitInputSchema.shape.title.describe(
		"Habit title. 1–100 characters.",
	),
	emoji: createHabitInputSchema.shape.emoji.describe(
		"Exactly one emoji, e.g. 🧘.",
	),
	description: createHabitInputSchema.shape.description.describe(
		"Habit description. Up to 2000 characters.",
	),
	goalId: z
		.string()
		.uuid()
		.optional()
		.describe("UUID of a Goal to link the Habit to."),
});

const updateHabitSchema = z.object({
	id: z.string().min(1, "id is required").describe("ID of the Habit."),
	title: updateHabitInputSchema.shape.title.describe("New title."),
	emoji: updateHabitInputSchema.shape.emoji.describe(
		"New emoji (exactly one).",
	),
	description: updateHabitInputSchema.shape.description.describe(
		"New description. Pass null to clear it.",
	),
	goalId: updateHabitInputSchema.shape.goalId.describe(
		"UUID of the Goal to link the Habit to (sets or changes the link), or null to clear the link.",
	),
	status: habitStatusSchema
		.optional()
		.describe(
			"New status: working, frozen or archived. Going to frozen starts a Freeze period; leaving frozen ends it. Streaks skip Freeze periods.",
		),
	localDate: localDate("localDate")
		.optional()
		.describe(
			"The local date YYYY-MM-DD a status change takes effect on (when a Freeze period starts or ends). Omit it to use today in the server's user timezone.",
		),
});

const deleteHabitSchema = z.object({
	id: z.string().min(1, "id is required").describe("ID of the Habit."),
});

const checkInSchema = z.object({
	habitId: habitIdSchema,
	date: localDate("date").describe(
		"The local date YYYY-MM-DD the Habit was practised on. Required: there is no default. Any past date is allowed (also before the Habit was created); a date after today is refused.",
	),
});

const listCheckInsSchema = z.object({
	from: localDate("from").describe("First local date YYYY-MM-DD, included."),
	to: localDate("to").describe(
		`Last local date YYYY-MM-DD, included. At most ${MAX_MCP_CHECK_IN_RANGE_DAYS} days from \`from\`.`,
	),
	habitIds: z
		.array(z.string().min(1))
		.optional()
		.describe("Only Check-ins and Freeze periods of these Habits."),
	status: statusFilter.describe(
		"Only Habits with this status, or any of these statuses.",
	),
});

function text(body: unknown, isError?: boolean): MCPResponse {
	return {
		content: [
			{
				type: "text" as const,
				text: typeof body === "string" ? body : JSON.stringify(body),
			},
		],
		...(isError ? { isError: true } : {}),
	};
}

const ok = (data: Record<string, unknown>) => text({ success: true, ...data });
const fail = (message: string) => text(`Error: ${message}`, true);

function describeIssues(error: z.ZodError): string {
	return error.issues
		.map((i) =>
			i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message,
		)
		.join("; ");
}

/** Maps the core errors to messages an agent can act on. */
async function guard(run: () => Promise<MCPResponse>): Promise<MCPResponse> {
	try {
		return await run();
	} catch (error) {
		if (error instanceof HabitNotFoundError) return fail("Habit not found");
		if (error instanceof GoalNotFoundError) return fail("Goal not found");
		if (error instanceof InvalidTimeZoneError) return fail(error.message);
		return fail(error instanceof Error ? error.message : "Unknown error");
	}
}

function matchesStatus(
	habit: Habit,
	status: HabitStatus | HabitStatus[] | undefined,
): boolean {
	if (status === undefined) return true;
	return Array.isArray(status)
		? status.includes(habit.status)
		: habit.status === status;
}

export const handleListHabits: MCPToolHandler<
	z.infer<typeof listHabitsSchema>
> = (args, context) =>
	guard(async () => {
		const parsed = listHabitsSchema.safeParse(args);
		if (!parsed.success) return fail(describeIssues(parsed.error));
		const { status, date } = parsed.data;
		const userId = context.user.id;
		const { today, timeZone } = userTodayNow();

		const habits = (await readHabits(userId)).filter((h) =>
			matchesStatus(h, status),
		);
		// The same Streak math as the web UI, as of the user's today.
		const streaks = await readHabitStreaks(userId, today);
		const checkedOnDate =
			date === undefined
				? undefined
				: new Set(
						(await readCheckIns(userId, { from: date, to: date })).map(
							(c) => c.habitId,
						),
					);
		// A Vacation covers every Habit, so it is one field beside the list.
		const [vacation = null] = await readVacations(userId, {
			from: today,
			to: today,
		});

		return ok({
			vacation,
			data: habits.map((h) => ({
				id: h.id,
				title: h.title,
				description: h.description ?? null,
				emoji: h.emoji,
				status: h.status,
				goalId: h.goalId ?? null,
				orderNum: h.orderNum,
				streak: streaks[h.id]?.streak ?? 0,
				longestStreak: streaks[h.id]?.longestStreak ?? 0,
				...(checkedOnDate ? { checkedIn: checkedOnDate.has(h.id) } : {}),
			})),
			today,
			timeZone,
		});
	});

export const handleCreateHabit: MCPToolHandler<
	z.infer<typeof createHabitSchema>
> = (args, context) =>
	guard(async () => {
		const parsed = createHabitSchema.safeParse(args);
		if (!parsed.success) return fail(describeIssues(parsed.error));
		const habit = await createHabit(
			parsed.data,
			context.user.id,
			context.actorType,
			context.tokenName,
		);
		return ok({ data: habit });
	});

export const handleUpdateHabit: MCPToolHandler<
	z.infer<typeof updateHabitSchema>
> = (args, context) =>
	guard(async () => {
		const parsed = updateHabitSchema.safeParse(args);
		if (!parsed.success) return fail(describeIssues(parsed.error));
		const { id, ...fields } = parsed.data;
		// A status change needs a local date for its Freeze period. The web
		// client sends its own; an agent without one gets the user's today.
		const localDate =
			fields.localDate ??
			(fields.status !== undefined ? userTodayNow().today : undefined);
		const habit = await updateHabit(
			id,
			{ ...fields, localDate },
			context.user.id,
			context.actorType,
			context.tokenName,
		);
		return ok({ data: habit });
	});

export const handleDeleteHabit: MCPToolHandler<
	z.infer<typeof deleteHabitSchema>
> = (args, context) =>
	guard(async () => {
		const parsed = deleteHabitSchema.safeParse(args);
		if (!parsed.success) return fail(describeIssues(parsed.error));
		const { checkInsRemoved } = await deleteHabit(
			parsed.data.id,
			context.user.id,
			context.actorType,
			context.tokenName,
		);
		return ok({ id: parsed.data.id, checkInsRemoved });
	});

/**
 * Runs a Check-in write. The core future-date rule throws
 * `FutureCheckInDateError`; it is reported with the timezone it was judged in.
 */
async function reportFutureDate(
	{ date, today, timeZone }: { date: string; today: string; timeZone: string },
	run: () => Promise<MCPResponse>,
): Promise<MCPResponse> {
	try {
		return await run();
	} catch (error) {
		if (error instanceof FutureCheckInDateError) {
			return fail(`date ${date} is after today (${today} in ${timeZone})`);
		}
		throw error;
	}
}

export const handleCheckIn: MCPToolHandler<z.infer<typeof checkInSchema>> = (
	args,
	context,
) =>
	guard(async () => {
		const parsed = checkInSchema.safeParse(args);
		if (!parsed.success) return fail(describeIssues(parsed.error));
		const { habitId, date } = parsed.data;
		const { today, timeZone } = userTodayNow();
		return reportFutureDate({ date, today, timeZone }, async () => {
			const { created } = await checkIn(
				habitId,
				{ date, today },
				context.user.id,
				context.actorType,
				context.tokenName,
			);
			return ok({ habitId, date, created });
		});
	});

export const handleUndoCheckIn: MCPToolHandler<
	z.infer<typeof checkInSchema>
> = (args, context) =>
	guard(async () => {
		const parsed = checkInSchema.safeParse(args);
		if (!parsed.success) return fail(describeIssues(parsed.error));
		const { habitId, date } = parsed.data;
		const { today, timeZone } = userTodayNow();
		return reportFutureDate({ date, today, timeZone }, async () => {
			const { removed } = await undoCheckIn(
				habitId,
				{ date, today },
				context.user.id,
				context.actorType,
				context.tokenName,
			);
			return ok({ habitId, date, removed });
		});
	});

export const handleListCheckIns: MCPToolHandler<
	z.infer<typeof listCheckInsSchema>
> = (args, context) =>
	guard(async () => {
		const parsed = listCheckInsSchema.safeParse(args);
		if (!parsed.success) return fail(describeIssues(parsed.error));
		const range = checkInRangeSchema(MAX_MCP_CHECK_IN_RANGE_DAYS).safeParse({
			from: parsed.data.from,
			to: parsed.data.to,
		});
		if (!range.success) return fail(describeIssues(range.error));
		const { habitIds, status } = parsed.data;
		const userId = context.user.id;

		// Without a filter every Check-in of the user is read, so Habits need no
		// lookup. With one, resolve it against the caller's own Habits only.
		let ids: string[] | undefined;
		if (habitIds !== undefined || status !== undefined) {
			const habits = await readHabits(userId);
			const unknown = (habitIds ?? []).filter(
				(id) => !habits.some((h) => h.id === id),
			);
			if (unknown.length > 0) {
				return fail(`Habit not found: ${unknown.join(", ")}`);
			}
			ids = habits
				.filter(
					(h) =>
						matchesStatus(h, status) &&
						(habitIds === undefined || habitIds.includes(h.id)),
				)
				.map((h) => h.id);
		}

		const checkIns = await readCheckIns(userId, range.data, ids);
		const freezePeriods = await readFreezePeriods(userId, range.data, ids);
		// Vacations apply to every Habit, so the Habit filters do not narrow them.
		const vacations = await readVacations(userId, range.data);
		return ok({ checkIns, freezePeriods, vacations });
	});

export const habitTools = [
	{
		name: "focus_list_habits",
		description: `List Habits, optionally by status, in the user's Habit order (orderNum ascending). Each Habit has id, title, description, emoji, status (working, frozen, archived), goalId (the Goal link), orderNum, streak (current Streak) and longestStreak (Longest streak). The Streak is computed as of today in the server's user timezone, and the response returns that \`today\` and \`timeZone\`. Streaks skip Frozen days and Vacation days. The response also has \`vacation\`: the Vacation covering today as { id, title, startDate, endDate }, or null. Pass \`date\` to also get \`checkedIn\`: whether a Check-in exists on that date. ${DATES}`,
		schema: listHabitsSchema,
		handler: handleListHabits,
	},
	{
		name: "focus_create_habit",
		description:
			"Create a Habit: a daily practice to track. Title and emoji are required. It starts Working. Optionally link it to a Goal with goalId. Returns the Habit.",
		schema: createHabitSchema,
		handler: handleCreateHabit,
	},
	{
		name: "focus_update_habit",
		description: `Update a Habit by id. Partial: only include changed fields. goalId sets or changes the Goal link, null clears it. A status change records a Freeze period exactly like the web UI: going Frozen starts one, leaving Frozen ends it. ${DATES} Omit localDate on a status change to use today.`,
		schema: updateHabitSchema,
		handler: handleUpdateHabit,
	},
	{
		name: "focus_delete_habit",
		description:
			"Delete a Habit for good, with all its Check-ins and Freeze periods. Returns { success, id, checkInsRemoved }: how many Check-ins were removed. To keep the history, set the status to archived instead.",
		schema: deleteHabitSchema,
		handler: handleDeleteHabit,
	},
	{
		name: "focus_check_in",
		description: `Check in: mark that a Habit was practised on one local date. \`date\` is required: never assume today, ask the user's date if unsure. Any past date is allowed, also before the Habit was created; a date after today is refused. One Check-in per Habit per date, so a repeat returns created: false. ${DATES}`,
		schema: checkInSchema,
		handler: handleCheckIn,
	},
	{
		name: "focus_undo_check_in",
		description: `Undo a Check-in: remove the Check-in of a Habit on one local date. \`date\` is required: there is no default. A date after today is refused. Undoing a date with no Check-in returns removed: false. ${DATES}`,
		schema: checkInSchema,
		handler: handleUndoCheckIn,
	},
	{
		name: "focus_list_check_ins",
		description: `List Check-ins from \`from\` to \`to\` (both required, both included, at most ${MAX_MCP_CHECK_IN_RANGE_DAYS} days). Returns checkIns as { habitId, date } and the Freeze periods of the listed Habits that overlap the range ({ habitId, startDate, endDate }, endDate null while still Frozen), so a missed day can be told from a Frozen day. It also returns \`vacations\`: every Vacation overlapping the range as { id, title, startDate, endDate }, which apply to every Habit, so a missed day can be told from a Vacation day. Narrow the Check-ins and Freeze periods with habitIds and/or status; Vacations are never narrowed. ${DATES}`,
		schema: listCheckInsSchema,
		handler: handleListCheckIns,
	},
];

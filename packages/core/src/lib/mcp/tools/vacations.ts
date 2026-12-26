import { z } from "zod";
import {
	createVacationInputSchema,
	updateVacationInputSchema,
} from "../../../types/vacation";
import {
	createVacation,
	deleteVacation,
	readVacations,
	updateVacation,
	VacationDatesError,
	VacationNotFoundError,
	VacationOverlapError,
} from "../../vacations";
import type { MCPResponse, MCPToolHandler } from "../types";

const DATES =
	"Dates are the user's local calendar dates, written YYYY-MM-DD, both included. Any date is allowed, past or future.";

const RULES =
	"endDate must not be before startDate (a one-day Vacation has the same start and end). Vacations may not overlap: the error names the existing one. A Vacation may start the day after another ends.";

const vacationIdSchema = z
	.string({ error: "id is required" })
	.min(1, "id is required")
	.describe("ID of the Vacation, from focus_list_vacations.");

const createVacationSchema = z.object({
	title: createVacationInputSchema.shape.title.describe(
		"Optional name, e.g. Chiang Mai. 1–100 characters. null means no title.",
	),
	startDate: createVacationInputSchema.shape.startDate.describe(
		"First day of the Vacation, a local date YYYY-MM-DD. Required.",
	),
	endDate: createVacationInputSchema.shape.endDate.describe(
		"Last day of the Vacation, a local date YYYY-MM-DD, included. Required.",
	),
});

const listVacationsSchema = z.object({
	from: z.iso
		.date({ error: "from must be a local date YYYY-MM-DD" })
		.optional()
		.describe(
			"First local date YYYY-MM-DD of the range, included. Omit for no lower bound.",
		),
	to: z.iso
		.date({ error: "to must be a local date YYYY-MM-DD" })
		.optional()
		.describe(
			"Last local date YYYY-MM-DD of the range, included. Omit for no upper bound.",
		),
});

const updateVacationSchema = z.object({
	id: vacationIdSchema,
	title: updateVacationInputSchema.shape.title.describe(
		"New title. Pass null to clear it. Omit to keep it.",
	),
	startDate: updateVacationInputSchema.shape.startDate.describe(
		"New first day, a local date YYYY-MM-DD. Omit to keep it.",
	),
	endDate: updateVacationInputSchema.shape.endDate.describe(
		"New last day, a local date YYYY-MM-DD. Omit to keep it.",
	),
});

const deleteVacationSchema = z.object({ id: vacationIdSchema });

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
		if (error instanceof VacationNotFoundError) {
			return fail("Vacation not found");
		}
		if (
			error instanceof VacationDatesError ||
			error instanceof VacationOverlapError
		) {
			return fail(`${error.message}. Nothing was saved.`);
		}
		return fail(error instanceof Error ? error.message : "Unknown error");
	}
}

export const handleCreateVacation: MCPToolHandler<
	z.infer<typeof createVacationSchema>
> = (args, context) =>
	guard(async () => {
		const parsed = createVacationSchema.safeParse(args);
		if (!parsed.success) return fail(describeIssues(parsed.error));
		const vacation = await createVacation(
			parsed.data,
			context.user.id,
			context.actorType,
			context.tokenName,
		);
		return ok({ data: vacation });
	});

export const handleListVacations: MCPToolHandler<
	z.infer<typeof listVacationsSchema>
> = (args, context) =>
	guard(async () => {
		const parsed = listVacationsSchema.safeParse(args);
		if (!parsed.success) return fail(describeIssues(parsed.error));
		const { from, to } = parsed.data;
		if (from !== undefined && to !== undefined && from > to) {
			return fail(`from ${from} is after to ${to}`);
		}
		return ok({ data: await readVacations(context.user.id, { from, to }) });
	});

export const handleUpdateVacation: MCPToolHandler<
	z.infer<typeof updateVacationSchema>
> = (args, context) =>
	guard(async () => {
		const parsed = updateVacationSchema.safeParse(args);
		if (!parsed.success) return fail(describeIssues(parsed.error));
		const { id, ...fields } = parsed.data;
		const vacation = await updateVacation(
			id,
			fields,
			context.user.id,
			context.actorType,
			context.tokenName,
		);
		return ok({ data: vacation });
	});

export const handleDeleteVacation: MCPToolHandler<
	z.infer<typeof deleteVacationSchema>
> = (args, context) =>
	guard(async () => {
		const parsed = deleteVacationSchema.safeParse(args);
		if (!parsed.success) return fail(describeIssues(parsed.error));
		await deleteVacation(
			parsed.data.id,
			context.user.id,
			context.actorType,
			context.tokenName,
		);
		return ok({ id: parsed.data.id });
	});

export const vacationTools = [
	{
		name: "focus_create_vacation",
		description: `Create a Vacation: one date range, such as a trip, that applies to every Habit at once. On Vacation days a Streak neither counts a miss nor breaks, as on a Frozen day; a Check-in on one still counts. Habits keep their status: a Vacation never sets a Habit to Frozen. For an open-ended pause, set the Habit's status to frozen instead. title is optional; startDate and endDate are required. ${DATES} ${RULES} Returns the Vacation { id, title, startDate, endDate }.`,
		schema: createVacationSchema,
		handler: handleCreateVacation,
	},
	{
		name: "focus_list_vacations",
		description: `List Vacations overlapping from..to (both included), ordered by startDate. Omit both bounds for every Vacation. Use it to tell a Vacation day from a missed day, or to check for an overlap before creating one. ${DATES} Returns Vacations as { id, title, startDate, endDate }.`,
		schema: listVacationsSchema,
		handler: handleListVacations,
	},
	{
		name: "focus_update_vacation",
		description: `Update a Vacation by id. Partial: an omitted field keeps its value, title null clears the title. The rules apply to the resulting range. With no fields it is a no-op that returns the current Vacation. ${DATES} ${RULES} Returns the Vacation. Streaks change on the next read.`,
		schema: updateVacationSchema,
		handler: handleUpdateVacation,
	},
	{
		name: "focus_delete_vacation",
		description:
			"Delete one Vacation by id. Its days count again for Streaks on the next read: a Habit's missed days inside it break its Streak. Ask the user first. Returns { success, id }.",
		schema: deleteVacationSchema,
		handler: handleDeleteVacation,
	},
];

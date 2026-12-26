import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	createRecordingDb,
	type RecordedQuery,
} from "../../../__tests__/helpers/recording-db";

const h = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("../../../../db", () => ({ getDb: () => h.db }));
vi.mock("../../../actions", () => ({ logAction: vi.fn() }));

import { logAction } from "../../../actions";
import {
	handleCreateVacation,
	handleDeleteVacation,
	handleListVacations,
	handleUpdateVacation,
	vacationTools,
} from "../vacations";

const USER = "user-123";
const VACATION_ID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const agent = {
	user: {
		id: USER,
		name: "Test User",
		email: "test@example.com",
		emailVerified: true,
		image: null,
		createdAt: new Date(),
		updatedAt: new Date(),
	},
	actorType: "agent" as const,
	tokenName: "hermes",
};

function row(overrides: Record<string, unknown> = {}) {
	return {
		id: VACATION_ID,
		userId: USER,
		title: "Chiang Mai",
		startDate: "2026-12-10",
		endDate: "2026-12-20",
		createdAt: new Date("2026-12-01T00:00:00Z"),
		updatedAt: new Date("2026-12-01T00:00:00Z"),
		...overrides,
	};
}

const shape = (overrides: Record<string, unknown> = {}) => ({
	id: VACATION_ID,
	title: "Chiang Mai",
	startDate: "2026-12-10",
	endDate: "2026-12-20",
	...overrides,
});

function useDb(results: unknown[]) {
	const rec = createRecordingDb(results);
	h.db = rec.db;
	return rec.queries;
}

function expectScopedToUser(q: RecordedQuery) {
	if (q.op === "insert") {
		expect(q.values, `insert ${q.table}`).toMatchObject({ userId: USER });
		return;
	}
	expect(q.where, `${q.op} ${q.table} has no WHERE`).toBeDefined();
	expect(q.where).toContain(`"${q.table}"."user_id" = $`);
	expect(q.params).toContain(USER);
}

const body = (r: { content: Array<{ text: string }> }) => {
	const t = r.content[0]?.text ?? "";
	try {
		return JSON.parse(t);
	} catch {
		return t;
	}
};
const text = (r: { content: Array<{ text: string }> }) => r.content[0].text;

beforeEach(() => {
	vi.clearAllMocks();
});

describe("Vacation tool descriptions", () => {
	it("use the glossary words and say dates are local dates", () => {
		const all = vacationTools.map((t) => t.description).join("\n");
		for (const word of ["Vacation", "Habit", "Streak", "Frozen", "local"]) {
			expect(all, word).toContain(word);
		}
		expect(all).toContain("YYYY-MM-DD");
		expect(all).not.toMatch(/\bholiday\b/i);
	});

	it("name the four tools", () => {
		expect(vacationTools.map((t) => t.name)).toEqual([
			"focus_create_vacation",
			"focus_list_vacations",
			"focus_update_vacation",
			"focus_delete_vacation",
		]);
	});

	it("say an update with no fields is a no-op that returns the current Vacation", () => {
		const update = vacationTools.find(
			(t) => t.name === "focus_update_vacation",
		);
		expect(update?.description).toContain(
			"With no fields it is a no-op that returns the current Vacation.",
		);
	});

	it("say a Vacation never sets a Habit to Frozen and may start the day after another ends", () => {
		const create = vacationTools[0].description;
		expect(create).toContain("never sets a Habit to Frozen");
		expect(create).toContain("day after another ends");
	});
});

describe("focus_create_vacation", () => {
	it("creates a Vacation and returns it", async () => {
		useDb([[], [row()]]);
		const result = await handleCreateVacation(
			{ title: "Chiang Mai", startDate: "2026-12-10", endDate: "2026-12-20" },
			agent,
		);
		expect(result.isError).toBeUndefined();
		expect(body(result)).toEqual({ success: true, data: shape() });
	});

	it("creates a Vacation without a title, listed with title null", async () => {
		const queries = useDb([[], [row({ title: null })]]);
		const result = await handleCreateVacation(
			{ startDate: "2026-12-10", endDate: "2026-12-20" },
			agent,
		);
		expect(body(result).data.title).toBeNull();
		expect(queries[1].values).toMatchObject({ title: null });
	});

	it("allows a one-day Vacation", async () => {
		useDb([[], [row({ endDate: "2026-12-10" })]]);
		const result = await handleCreateVacation(
			{ startDate: "2026-12-10", endDate: "2026-12-10" },
			agent,
		);
		expect(result.isError).toBeUndefined();
	});

	it("allows past dates, so a forgotten trip can be backfilled", async () => {
		useDb([[], [row({ startDate: "2024-03-01", endDate: "2024-03-09" })]]);
		const result = await handleCreateVacation(
			{ startDate: "2024-03-01", endDate: "2024-03-09" },
			agent,
		);
		expect(result.isError).toBeUndefined();
	});

	it("reports an end date before the start date, naming both, saving nothing", async () => {
		const queries = useDb([[]]);
		const result = await handleCreateVacation(
			{ startDate: "2026-12-10", endDate: "2026-12-09" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toBe(
			"Error: endDate 2026-12-09 is before startDate 2026-12-10. Nothing was saved.",
		);
		expect(queries.some((q) => q.op === "insert")).toBe(false);
	});

	it("takes title null as no title, returned as null", async () => {
		const queries = useDb([[], [row({ title: null })]]);
		const result = await handleCreateVacation(
			{ title: null, startDate: "2026-12-10", endDate: "2026-12-20" },
			agent,
		);
		expect(result.isError).toBeUndefined();
		expect(queries[1].values).toMatchObject({ title: null });
		expect(body(result).data.title).toBeNull();
	});

	it("reports an overlap, naming the existing Vacation by title and dates", async () => {
		const queries = useDb([[row()]]);
		const result = await handleCreateVacation(
			{ startDate: "2026-12-20", endDate: "2026-12-25" },
			agent,
		);
		expect(result.isError).toBe(true);
		// Exactly one period between the sentences.
		expect(text(result)).toBe(
			`Error: The dates overlap the existing Vacation "Chiang Mai" (2026-12-10 to 2026-12-20, id ${VACATION_ID}). ` +
				"Change that one, or pick dates that do not touch it: a Vacation may start the day after another ends. Nothing was saved.",
		);
		expect(text(result)).not.toContain("..");
		expect(queries.some((q) => q.op === "insert")).toBe(false);
	});

	it("allows adjacent Vacations", async () => {
		useDb([
			[row()],
			[row({ id: OTHER, startDate: "2026-12-21", endDate: "2026-12-25" })],
		]);
		const result = await handleCreateVacation(
			{ startDate: "2026-12-21", endDate: "2026-12-25" },
			agent,
		);
		expect(result.isError).toBeUndefined();
	});

	it("requires both dates as local dates YYYY-MM-DD", async () => {
		for (const args of [
			{ startDate: "2026-12-10" },
			{ endDate: "2026-12-10" },
			{ startDate: "12/10", endDate: "2026-12-12" },
			{ startDate: "2026-12-10T00:00:00Z", endDate: "2026-12-12" },
		]) {
			const result = await handleCreateVacation(args as never, agent);
			expect(result.isError, JSON.stringify(args)).toBe(true);
			expect(text(result)).toMatch(/Date/);
		}
	});

	it("logs the create as an agent action on a vacation", async () => {
		useDb([[], [row()]]);
		await handleCreateVacation(
			{ startDate: "2026-12-10", endDate: "2026-12-20" },
			agent,
		);
		expect(logAction).toHaveBeenCalledWith(
			expect.objectContaining({
				entityType: "vacation",
				actionType: "create",
				actorType: "agent",
				metadata: expect.objectContaining({ tokenName: "hermes" }),
			}),
		);
	});
});

describe("focus_list_vacations", () => {
	const vacations = [
		row({ id: "a", startDate: "2026-11-01", endDate: "2026-11-30" }),
		row({ id: "b", startDate: "2026-12-01", endDate: "2026-12-05" }),
		row({ id: "c", startDate: "2026-12-31", endDate: "2027-01-03" }),
	];

	it("lists every Vacation with no bounds, ordered by startDate", async () => {
		const queries = useDb([vacations]);
		const result = body(await handleListVacations({}, agent));
		expect(result.success).toBe(true);
		expect(result.data.map((v: { id: string }) => v.id)).toEqual([
			"a",
			"b",
			"c",
		]);
		expect(queries[0].orderBy).toBe('"vacations"."start_date" asc');
	});

	it("returns Vacations overlapping the range, both bounds included", async () => {
		useDb([vacations]);
		const result = body(
			await handleListVacations(
				{ from: "2026-11-30", to: "2026-12-31" },
				agent,
			),
		);
		expect(result.data.map((v: { id: string }) => v.id)).toEqual([
			"a",
			"b",
			"c",
		]);

		useDb([vacations]);
		const narrow = body(
			await handleListVacations(
				{ from: "2026-12-06", to: "2026-12-30" },
				agent,
			),
		);
		expect(narrow.data).toEqual([]);
	});

	it("takes a single bound", async () => {
		useDb([vacations]);
		const result = body(
			await handleListVacations({ from: "2026-12-31" }, agent),
		);
		expect(result.data.map((v: { id: string }) => v.id)).toEqual(["c"]);
	});

	it("returns each Vacation as { id, title, startDate, endDate } only", async () => {
		useDb([[row({ title: null })]]);
		const result = body(await handleListVacations({}, agent));
		expect(result.data[0]).toEqual(shape({ title: null }));
	});

	it("refuses from after to", async () => {
		const queries = useDb([vacations]);
		const result = await handleListVacations(
			{ from: "2026-12-31", to: "2026-12-01" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("after");
		expect(queries).toHaveLength(0);
	});

	it("refuses a malformed date", async () => {
		const result = await handleListVacations({ from: "12/01" }, agent);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("YYYY-MM-DD");
	});
});

describe("focus_update_vacation", () => {
	it("keeps an omitted field", async () => {
		const queries = useDb([[row()], [row({ endDate: "2026-12-22" })]]);
		const result = await handleUpdateVacation(
			{ id: VACATION_ID, endDate: "2026-12-22" },
			agent,
		);
		expect(body(result).data).toEqual(shape({ endDate: "2026-12-22" }));
		expect(queries[1].values).toMatchObject({
			title: "Chiang Mai",
			startDate: "2026-12-10",
		});
	});

	it("clears the title with null", async () => {
		const queries = useDb([[row()], [row({ title: null })]]);
		const result = await handleUpdateVacation(
			{ id: VACATION_ID, title: null },
			agent,
		);
		expect(queries[1].values).toMatchObject({ title: null });
		expect(body(result).data.title).toBeNull();
	});

	it("applies the date rule to the resulting range", async () => {
		const queries = useDb([[row()]]);
		const result = await handleUpdateVacation(
			{ id: VACATION_ID, endDate: "2026-12-09" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("before startDate");
		expect(queries.some((q) => q.op === "update")).toBe(false);
	});

	it("applies the overlap rule to the resulting range, naming the other Vacation", async () => {
		const queries = useDb([
			[
				row(),
				row({
					id: OTHER,
					title: "Tokyo",
					startDate: "2026-12-25",
					endDate: "2026-12-28",
				}),
			],
		]);
		const result = await handleUpdateVacation(
			{ id: VACATION_ID, endDate: "2026-12-25" },
			agent,
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("Tokyo");
		expect(queries.some((q) => q.op === "update")).toBe(false);
	});

	it("reports another user's or an unknown Vacation as Vacation not found, writing nothing", async () => {
		const queries = useDb([[]]);
		const result = await handleUpdateVacation({ id: OTHER, title: "x" }, agent);
		expect(result.isError).toBe(true);
		expect(text(result)).toBe("Error: Vacation not found");
		expect(queries.some((q) => q.op === "update")).toBe(false);
	});

	it("returns the current Vacation unchanged when no field is given, writing nothing", async () => {
		const queries = useDb([[row()]]);
		const result = await handleUpdateVacation({ id: VACATION_ID }, agent);
		expect(body(result)).toEqual({ success: true, data: shape() });
		expect(queries.map((q) => q.op)).toEqual(["select"]);
		expect(logAction).not.toHaveBeenCalled();
	});

	it("requires an id", async () => {
		const result = await handleUpdateVacation({ title: "x" } as never, agent);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("id");
	});
});

describe("focus_delete_vacation", () => {
	it("deletes one Vacation and returns its id", async () => {
		const queries = useDb([[row()]]);
		const result = await handleDeleteVacation({ id: VACATION_ID }, agent);
		expect(body(result)).toEqual({ success: true, id: VACATION_ID });
		expect(queries).toHaveLength(1);
		expect(queries[0].op).toBe("delete");
		expect(queries[0].params).toContain(VACATION_ID);
	});

	it("reports an unknown id, or another user's, as Vacation not found", async () => {
		useDb([[]]);
		const result = await handleDeleteVacation({ id: OTHER }, agent);
		expect(result.isError).toBe(true);
		expect(text(result)).toBe("Error: Vacation not found");
	});
});

describe("every Vacation tool is scoped to the token's user", () => {
	const cases: Array<[string, () => Promise<unknown>, unknown[]]> = [
		[
			"focus_create_vacation",
			() =>
				handleCreateVacation(
					{ startDate: "2026-12-10", endDate: "2026-12-20" },
					agent,
				),
			[[], [row()]],
		],
		["focus_list_vacations", () => handleListVacations({}, agent), [[row()]]],
		[
			"focus_update_vacation",
			() => handleUpdateVacation({ id: VACATION_ID, title: "x" }, agent),
			[[row()], [row()]],
		],
		[
			"focus_delete_vacation",
			() => handleDeleteVacation({ id: VACATION_ID }, agent),
			[[row()]],
		],
	];

	it.each(cases)("%s", async (_name, run, results) => {
		const queries = useDb(results);
		const result = (await run()) as { isError?: boolean };
		expect(result.isError).toBeUndefined();
		expect(queries.length).toBeGreaterThan(0);
		for (const q of queries) expectScopedToUser(q);
	});
});

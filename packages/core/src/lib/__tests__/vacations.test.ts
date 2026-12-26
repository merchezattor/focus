import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRecordingDb, type RecordedQuery } from "./helpers/recording-db";

const h = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("../../db", () => ({ getDb: () => h.db }));
vi.mock("../actions", () => ({ logAction: vi.fn() }));

import { logAction } from "../actions";
import {
	createVacation,
	deleteVacation,
	describeVacation,
	endsBeforeStart,
	findOverlappingVacation,
	overlapsRange,
	readVacations,
	updateVacation,
	VacationDatesError,
	VacationNotFoundError,
	VacationOverlapError,
} from "../vacations";

const USER = "user-123";
const VACATION_ID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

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

function useDb(results: unknown[]) {
	const rec = createRecordingDb(results);
	h.db = rec.db;
	return rec.queries;
}

function expectScopedToUser(q: RecordedQuery) {
	if (q.op === "insert") {
		expect(q.values).toMatchObject({ userId: USER });
		return;
	}
	expect(q.where, `${q.op} ${q.table} has no WHERE`).toBeDefined();
	expect(q.where).toContain(`"${q.table}"."user_id" = $`);
	expect(q.params).toContain(USER);
}

const ops = (queries: RecordedQuery[]) =>
	queries.map((q) => `${q.op} ${q.table}`);

beforeEach(() => {
	vi.clearAllMocks();
});

describe("endsBeforeStart", () => {
	it("is true for an end date before the start date", () => {
		expect(endsBeforeStart("2026-12-10", "2026-12-09")).toBe(true);
	});

	it("names both dates in the error a refused range throws", () => {
		const message = new VacationDatesError("2026-12-10", "2026-12-09").message;
		expect(message).toBe("endDate 2026-12-09 is before startDate 2026-12-10");
	});

	it("is false for a one-day Vacation", () => {
		expect(endsBeforeStart("2026-12-10", "2026-12-10")).toBe(false);
	});

	it("is false for past and future ranges: a forgotten trip can be backfilled", () => {
		expect(endsBeforeStart("2024-01-01", "2024-01-05")).toBe(false);
		expect(endsBeforeStart("2031-01-01", "2031-01-05")).toBe(false);
	});
});

describe("overlapsRange", () => {
	const vacation = { startDate: "2026-12-10", endDate: "2026-12-20" };

	it("includes both bounds", () => {
		expect(
			overlapsRange(vacation, { from: "2026-12-20", to: "2026-12-25" }),
		).toBe(true);
		expect(
			overlapsRange(vacation, { from: "2026-12-01", to: "2026-12-10" }),
		).toBe(true);
	});

	it("excludes a range that ends the day before or starts the day after", () => {
		expect(
			overlapsRange(vacation, { from: "2026-12-01", to: "2026-12-09" }),
		).toBe(false);
		expect(
			overlapsRange(vacation, { from: "2026-12-21", to: "2026-12-25" }),
		).toBe(false);
	});

	it("treats a missing bound as open", () => {
		expect(overlapsRange(vacation, {})).toBe(true);
		expect(overlapsRange(vacation, { from: "2026-12-21" })).toBe(false);
		expect(overlapsRange(vacation, { to: "2026-12-09" })).toBe(false);
		expect(overlapsRange(vacation, { to: "2026-12-10" })).toBe(true);
	});
});

describe("findOverlappingVacation", () => {
	const existing = [
		{
			id: VACATION_ID,
			title: "Chiang Mai",
			startDate: "2026-12-10",
			endDate: "2026-12-20",
		},
	];

	it("finds a Vacation that shares a day", () => {
		expect(
			findOverlappingVacation(
				{ startDate: "2026-12-20", endDate: "2026-12-25" },
				existing,
			),
		).toBe(existing[0]);
	});

	it("allows a Vacation that starts the day after another ends", () => {
		expect(
			findOverlappingVacation(
				{ startDate: "2026-12-21", endDate: "2026-12-25" },
				existing,
			),
		).toBeUndefined();
	});

	it("allows a Vacation that ends the day before another starts", () => {
		expect(
			findOverlappingVacation(
				{ startDate: "2026-12-01", endDate: "2026-12-09" },
				existing,
			),
		).toBeUndefined();
	});

	it("ignores the Vacation being updated", () => {
		expect(
			findOverlappingVacation(
				{ startDate: "2026-12-12", endDate: "2026-12-18" },
				existing,
				VACATION_ID,
			),
		).toBeUndefined();
	});
});

describe("describeVacation", () => {
	it("names a titled Vacation by title and dates", () => {
		expect(
			describeVacation({
				id: VACATION_ID,
				title: "Chiang Mai",
				startDate: "2026-12-10",
				endDate: "2026-12-20",
			}),
		).toBe(`"Chiang Mai" (2026-12-10 to 2026-12-20, id ${VACATION_ID})`);
	});

	it("names an untitled Vacation by its dates", () => {
		expect(
			describeVacation({
				id: VACATION_ID,
				title: null,
				startDate: "2026-12-10",
				endDate: "2026-12-20",
			}),
		).toBe(`(2026-12-10 to 2026-12-20, id ${VACATION_ID})`);
	});
});

describe("readVacations", () => {
	it("reads only the caller's Vacations, by start date", async () => {
		const queries = useDb([[row()]]);
		const result = await readVacations(USER);
		expect(ops(queries)).toEqual(["select vacations"]);
		expectScopedToUser(queries[0]);
		expect(queries[0].orderBy).toBe('"vacations"."start_date" asc');
		expect(result).toEqual([
			{
				id: VACATION_ID,
				title: "Chiang Mai",
				startDate: "2026-12-10",
				endDate: "2026-12-20",
			},
		]);
	});

	it("returns every Vacation with no bounds", async () => {
		useDb([
			[
				row(),
				row({ id: OTHER, startDate: "2027-01-01", endDate: "2027-01-02" }),
			],
		]);
		expect(await readVacations(USER)).toHaveLength(2);
	});

	it("returns the Vacations overlapping the range, both bounds included", async () => {
		useDb([
			[
				row({ id: "a", startDate: "2026-11-01", endDate: "2026-11-30" }),
				row({ id: "b", startDate: "2026-11-25", endDate: "2026-12-01" }),
				row({ id: "c", startDate: "2026-12-31", endDate: "2027-01-05" }),
				row({ id: "d", startDate: "2027-01-01", endDate: "2027-01-05" }),
			],
		]);
		const result = await readVacations(USER, {
			from: "2026-12-01",
			to: "2026-12-31",
		});
		expect(result.map((v) => v.id)).toEqual(["b", "c"]);
	});
});

describe("createVacation", () => {
	const input = {
		title: "Chiang Mai",
		startDate: "2026-12-10",
		endDate: "2026-12-20",
	};

	it("inserts one Vacation owned by the caller and returns it", async () => {
		const queries = useDb([[], [row()]]);
		const result = await createVacation(input, USER, "agent", "hermes");
		expect(ops(queries)).toEqual(["select vacations", "insert vacations"]);
		for (const q of queries) expectScopedToUser(q);
		expect(queries[1].values).toMatchObject({
			title: "Chiang Mai",
			startDate: "2026-12-10",
			endDate: "2026-12-20",
		});
		expect(result).toEqual({ id: VACATION_ID, ...input });
	});

	it("stores no title as null", async () => {
		const queries = useDb([[], [row({ title: null })]]);
		const result = await createVacation(
			{ startDate: "2026-12-10", endDate: "2026-12-20" },
			USER,
		);
		expect(queries[1].values).toMatchObject({ title: null });
		expect(result.title).toBeNull();
	});

	it("takes title null as no title, stored and returned as null", async () => {
		const queries = useDb([[], [row({ title: null })]]);
		const result = await createVacation(
			{ title: null, startDate: "2026-12-10", endDate: "2026-12-20" },
			USER,
		);
		expect(queries[1].values).toMatchObject({ title: null });
		expect(result.title).toBeNull();
	});

	it("refuses an end date before the start date, writing nothing", async () => {
		const queries = useDb([[]]);
		await expect(
			createVacation({ startDate: "2026-12-10", endDate: "2026-12-09" }, USER),
		).rejects.toBeInstanceOf(VacationDatesError);
		expect(queries.some((q) => q.op === "insert")).toBe(false);
		expect(logAction).not.toHaveBeenCalled();
	});

	it("allows a one-day Vacation", async () => {
		useDb([[], [row({ endDate: "2026-12-10" })]]);
		await expect(
			createVacation({ startDate: "2026-12-10", endDate: "2026-12-10" }, USER),
		).resolves.toMatchObject({
			startDate: "2026-12-10",
			endDate: "2026-12-10",
		});
	});

	it("allows a past and a future Vacation", async () => {
		const queries = useDb([[], [row()], [row()], [row()]]);
		await createVacation(
			{ startDate: "2025-01-01", endDate: "2025-01-05" },
			USER,
		);
		await createVacation(
			{ startDate: "2031-01-01", endDate: "2031-01-05" },
			USER,
		);
		expect(queries.filter((q) => q.op === "insert")).toHaveLength(2);
	});

	it("refuses an overlap, naming the existing Vacation, writing nothing", async () => {
		const queries = useDb([[row()]]);
		const error = await createVacation(
			{ startDate: "2026-12-20", endDate: "2026-12-25" },
			USER,
		).catch((e) => e);
		expect(error).toBeInstanceOf(VacationOverlapError);
		expect(error.message).toContain("Chiang Mai");
		expect(error.message).toContain("2026-12-10");
		expect(error.message).toContain("2026-12-20");
		expect(queries.some((q) => q.op === "insert")).toBe(false);
		expect(logAction).not.toHaveBeenCalled();
	});

	it("names an untitled existing Vacation by its dates", async () => {
		useDb([[row({ title: null })]]);
		const error = await createVacation(
			{ startDate: "2026-12-15", endDate: "2026-12-16" },
			USER,
		).catch((e) => e);
		expect(error).toBeInstanceOf(VacationOverlapError);
		expect(error.message).toContain("2026-12-10 to 2026-12-20");
		expect(error.message).not.toContain("null");
	});

	it("words the overlap error without a final period, so a caller can add a sentence", async () => {
		useDb([[row()]]);
		const error = await createVacation(
			{ startDate: "2026-12-15", endDate: "2026-12-16" },
			USER,
		).catch((e) => e);
		expect(error.message).toBe(
			`The dates overlap the existing Vacation "Chiang Mai" (2026-12-10 to 2026-12-20, id ${VACATION_ID}). ` +
				"Change that one, or pick dates that do not touch it: a Vacation may start the day after another ends",
		);
	});

	it("allows a Vacation that starts the day after another ends, or ends the day before one starts", async () => {
		const queries = useDb([[row()], [row()], [row()], [row()]]);
		await createVacation(
			{ startDate: "2026-12-21", endDate: "2026-12-25" },
			USER,
		);
		await createVacation(
			{ startDate: "2026-12-01", endDate: "2026-12-09" },
			USER,
		);
		expect(queries.filter((q) => q.op === "insert")).toHaveLength(2);
	});

	it("logs a vacation create with the actor and token name", async () => {
		useDb([[], [row()]]);
		await createVacation(input, USER, "agent", "hermes");
		expect(logAction).toHaveBeenCalledWith(
			expect.objectContaining({
				entityId: VACATION_ID,
				entityType: "vacation",
				actorType: "agent",
				actionType: "create",
				userId: USER,
				metadata: { title: "Chiang Mai", tokenName: "hermes" },
			}),
		);
	});
});

describe("updateVacation", () => {
	it("returns the current Vacation unchanged when no field is given, writing and logging nothing", async () => {
		const queries = useDb([[row()]]);
		const result = await updateVacation(VACATION_ID, {}, USER, "agent");
		expect(result).toEqual({
			id: VACATION_ID,
			title: "Chiang Mai",
			startDate: "2026-12-10",
			endDate: "2026-12-20",
		});
		expect(ops(queries)).toEqual(["select vacations"]);
		expect(logAction).not.toHaveBeenCalled();
	});

	it("still reports an unknown Vacation as not found when no field is given", async () => {
		useDb([[]]);
		await expect(updateVacation(OTHER, {}, USER)).rejects.toBeInstanceOf(
			VacationNotFoundError,
		);
	});

	it("treats title null as a field: it clears the title and logs", async () => {
		const queries = useDb([[row()], [row({ title: null })]]);
		await updateVacation(VACATION_ID, { title: null }, USER);
		expect(ops(queries)).toEqual(["select vacations", "update vacations"]);
		expect(logAction).toHaveBeenCalledTimes(1);
	});

	it("keeps an omitted field", async () => {
		const queries = useDb([[row()], [row({ endDate: "2026-12-22" })]]);
		await updateVacation(VACATION_ID, { endDate: "2026-12-22" }, USER);
		expect(queries[1].values).toMatchObject({
			title: "Chiang Mai",
			startDate: "2026-12-10",
			endDate: "2026-12-22",
		});
	});

	it("clears the title with null", async () => {
		const queries = useDb([[row()], [row({ title: null })]]);
		const result = await updateVacation(VACATION_ID, { title: null }, USER);
		expect(queries[1].values).toMatchObject({
			title: null,
			startDate: "2026-12-10",
			endDate: "2026-12-20",
		});
		expect(result.title).toBeNull();
	});

	it("sets the title", async () => {
		const queries = useDb([[row({ title: null })], [row()]]);
		await updateVacation(VACATION_ID, { title: "Chiang Mai" }, USER);
		expect(queries[1].values).toMatchObject({ title: "Chiang Mai" });
	});

	it("scopes the read and the write to the caller, by id and owner", async () => {
		const queries = useDb([[row()], [row()]]);
		await updateVacation(VACATION_ID, { title: "x" }, USER);
		for (const q of queries) expectScopedToUser(q);
		expect(queries[1].params).toContain(VACATION_ID);
	});

	it("refuses a result whose end date is before its start date, writing nothing", async () => {
		const queries = useDb([[row()]]);
		await expect(
			updateVacation(VACATION_ID, { endDate: "2026-12-09" }, USER),
		).rejects.toBeInstanceOf(VacationDatesError);
		expect(queries.some((q) => q.op === "update")).toBe(false);
		expect(logAction).not.toHaveBeenCalled();
	});

	it("does not overlap the Vacation itself", async () => {
		useDb([[row()], [row({ startDate: "2026-12-12" })]]);
		await expect(
			updateVacation(VACATION_ID, { startDate: "2026-12-12" }, USER),
		).resolves.toMatchObject({ startDate: "2026-12-12" });
	});

	it("refuses a range that would overlap another Vacation, naming it", async () => {
		const queries = useDb([
			[
				row(),
				row({
					id: OTHER,
					title: "Tokyo",
					startDate: "2026-12-25",
					endDate: "2026-12-30",
				}),
			],
		]);
		const error = await updateVacation(
			VACATION_ID,
			{ endDate: "2026-12-26" },
			USER,
		).catch((e) => e);
		expect(error).toBeInstanceOf(VacationOverlapError);
		expect(error.message).toContain("Tokyo");
		expect(queries.some((q) => q.op === "update")).toBe(false);
	});

	it("allows a range that becomes adjacent to another Vacation", async () => {
		useDb([
			[
				row(),
				row({ id: OTHER, startDate: "2026-12-25", endDate: "2026-12-30" }),
			],
			[row({ endDate: "2026-12-24" })],
		]);
		await expect(
			updateVacation(VACATION_ID, { endDate: "2026-12-24" }, USER),
		).resolves.toMatchObject({ endDate: "2026-12-24" });
	});

	it("reports an unknown or another user's Vacation as not found, writing nothing", async () => {
		const queries = useDb([[]]);
		await expect(
			updateVacation(OTHER, { title: "x" }, USER),
		).rejects.toBeInstanceOf(VacationNotFoundError);
		expect(queries.some((q) => q.op === "update")).toBe(false);
		expect(logAction).not.toHaveBeenCalled();
	});

	it("logs a vacation update", async () => {
		useDb([[row()], [row({ title: null })]]);
		await updateVacation(VACATION_ID, { title: null }, USER, "agent", "hermes");
		expect(logAction).toHaveBeenCalledWith(
			expect.objectContaining({
				entityId: VACATION_ID,
				entityType: "vacation",
				actionType: "update",
				changes: { title: null },
			}),
		);
	});
});

describe("deleteVacation", () => {
	it("deletes one Vacation by id and owner and logs it", async () => {
		const queries = useDb([[row()]]);
		await deleteVacation(VACATION_ID, USER, "agent", "hermes");
		expect(ops(queries)).toEqual(["delete vacations"]);
		expectScopedToUser(queries[0]);
		expect(queries[0].params).toContain(VACATION_ID);
		expect(logAction).toHaveBeenCalledWith(
			expect.objectContaining({
				entityId: VACATION_ID,
				entityType: "vacation",
				actionType: "delete",
				metadata: { title: "Chiang Mai", tokenName: "hermes" },
			}),
		);
	});

	it("reports nothing deleted as not found, logging nothing", async () => {
		useDb([[]]);
		await expect(deleteVacation(OTHER, USER)).rejects.toBeInstanceOf(
			VacationNotFoundError,
		);
		expect(logAction).not.toHaveBeenCalled();
	});
});

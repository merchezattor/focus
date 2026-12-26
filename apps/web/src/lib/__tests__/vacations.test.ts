import { afterEach, describe, expect, it, vi } from "vitest";
import { vacationsQuery } from "@/lib/queries";
import { vacationOn } from "@/lib/vacations";
import type { Vacation } from "@/types";

const trip: Vacation = {
	id: "v1",
	title: "Chiang Mai",
	startDate: "2026-12-24",
	endDate: "2026-12-30",
};
const earlier: Vacation = {
	id: "v0",
	title: null,
	startDate: "2026-12-01",
	endDate: "2026-12-03",
};

describe("vacationOn", () => {
	it("finds the Vacation on its first day, its last day and between", () => {
		expect(vacationOn([trip], "2026-12-24")).toBe(trip);
		expect(vacationOn([trip], "2026-12-27")).toBe(trip);
		expect(vacationOn([trip], "2026-12-30")).toBe(trip);
	});

	it("finds none the day before it starts or the day after it ends", () => {
		expect(vacationOn([trip], "2026-12-23")).toBeUndefined();
		expect(vacationOn([trip], "2026-12-31")).toBeUndefined();
	});

	it("finds a one-day Vacation on that day only", () => {
		const oneDay = { ...trip, startDate: "2026-12-25", endDate: "2026-12-25" };
		expect(vacationOn([oneDay], "2026-12-25")).toBe(oneDay);
		expect(vacationOn([oneDay], "2026-12-26")).toBeUndefined();
	});

	it("picks the one Vacation covering the date out of several", () => {
		expect(vacationOn([earlier, trip], "2026-12-02")).toBe(earlier);
		expect(vacationOn([earlier, trip], "2026-12-25")).toBe(trip);
	});

	it("finds none in an empty list", () => {
		expect(vacationOn([], "2026-12-25")).toBeUndefined();
	});
});

describe("vacationsQuery", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("reads the Vacations from GET /api/vacations", async () => {
		const fetchMock = vi.fn(async () => ({
			ok: true,
			json: async () => ({ vacations: [trip] }),
		}));
		vi.stubGlobal("fetch", fetchMock);

		const query = vacationsQuery();
		const data = await (query.queryFn as () => Promise<Vacation[]>)();

		expect(data).toEqual([trip]);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const calls = fetchMock.mock.calls as unknown as [string, RequestInit?][];
		expect(calls[0][0]).toBe("/api/vacations");
		expect(calls[0][1]?.method ?? "GET").toBe("GET");
	});
});

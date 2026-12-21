import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reportCheckInFailure, sendCheckIn } from "../check-ins";

function stubFetch(ok = true) {
	const fetchMock = vi.fn().mockResolvedValue({ ok, json: async () => ({}) });
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

describe("sendCheckIn", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("POSTs the Habit, the date and the client's today to make a Check-in", async () => {
		const fetchMock = stubFetch();
		await sendCheckIn({
			habitId: "h1",
			date: "2026-12-05",
			today: "2026-12-21",
			checking: true,
		});
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe("/api/habits/check-ins");
		expect(init.method).toBe("POST");
		expect(init.headers).toEqual({ "Content-Type": "application/json" });
		expect(JSON.parse(init.body)).toEqual({
			habitId: "h1",
			date: "2026-12-05",
			today: "2026-12-21",
		});
	});

	it("DELETEs with the Habit, the date and today in the query to undo a Check-in", async () => {
		const fetchMock = stubFetch();
		await sendCheckIn({
			habitId: "h1",
			date: "2026-12-05",
			today: "2026-12-21",
			checking: false,
		});
		expect(fetchMock.mock.calls[0][0]).toBe(
			"/api/habits/check-ins?habitId=h1&date=2026-12-05&today=2026-12-21",
		);
		expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
	});

	it("encodes the Habit id in the query", async () => {
		const fetchMock = stubFetch();
		await sendCheckIn({
			habitId: "a b&c",
			date: "2026-12-05",
			today: "2026-12-21",
			checking: false,
		});
		expect(fetchMock.mock.calls[0][0]).toContain("habitId=a%20b%26c&");
	});

	it.each([
		true,
		false,
	])("rejects when the server refuses (checking: %s)", async (checking) => {
		stubFetch(false);
		await expect(
			sendCheckIn({
				habitId: "h1",
				date: "2026-12-05",
				today: "2026-12-21",
				checking,
			}),
		).rejects.toThrow("Check-in request failed");
	});
});

describe("reportCheckInFailure", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("logs the error and says the Check-in could not be saved", () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		const toastError = vi.spyOn(toast, "error").mockImplementation(() => "");
		const error = new Error("boom");
		reportCheckInFailure(error, true);
		expect(log).toHaveBeenCalledWith(error);
		expect(toastError).toHaveBeenCalledWith("Failed to save Check-in");
	});

	it("says the undo failed when a Check-in was being undone", () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const toastError = vi.spyOn(toast, "error").mockImplementation(() => "");
		reportCheckInFailure(new Error("boom"), false);
		expect(toastError).toHaveBeenCalledWith("Failed to undo Check-in");
	});
});

import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	habitCheckInsQuery,
	habitStreaksQuery,
	habitsQuery,
} from "@/lib/queries";
import { queryClient } from "@/lib/query-client";
import { createHabit, createHabitStreak } from "@/test/fixtures";
import { render, screen, waitFor, within } from "@/test/test-utils";
import type { Habit } from "@/types";
import { HabitsGroup } from "../HabitsGroup";

// These tests use the real `next/navigation` shim, so `router.refresh()` is
// the TanStack Query invalidation that the app does. Only the TanStack Router
// it reads (there is no router in a unit test) is replaced.
vi.mock("next/navigation", async () => {
	return await vi.importActual("@/compat/next-navigation");
});
vi.mock("@tanstack/react-router", () => ({
	useRouter: () => ({ navigate: vi.fn(), history: {} }),
	useRouterState: () => "",
}));

const STREAKS = habitStreaksQuery("2026-12-21");
const CHECK_INS = habitCheckInsQuery("2026-12-01", "2026-12-31");

const initialHabits = [
	createHabit({ id: "h1", title: "Meditate", emoji: "🧘", orderNum: 0 }),
];

/** What the Today route does: read the Habits from the shared query. */
function ConnectedGroup() {
	const { data } = useQuery(habitsQuery());
	return data ? (
		<HabitsGroup
			habits={data}
			streaks={{ h1: createHabitStreak({ streak: 12 }) }}
			goals={[]}
		/>
	) : null;
}

/** The HTTP boundary: a server that holds the Habits and logs each request. */
function stubServer(initial: Habit[]) {
	let habits = initial;
	const requests: { method: string; url: string; body?: unknown }[] = [];
	const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
		const method = init?.method ?? "GET";
		const body = init?.body ? JSON.parse(String(init.body)) : undefined;
		requests.push({ method, url, body });
		if (url === "/api/habits" && method === "PUT") {
			habits = habits.map((h) =>
				h.id === body.id ? { ...h, ...body, id: h.id } : h,
			);
			return { ok: true, json: async () => ({ habit: habits[0] }) };
		}
		if (url === "/api/habits") {
			return { ok: true, json: async () => ({ habits }) };
		}
		return { ok: true, json: async () => ({}) };
	});
	vi.stubGlobal("fetch", fetchMock);
	return { requests };
}

function renderConnected() {
	return render(
		<QueryClientProvider client={queryClient}>
			<ConnectedGroup />
		</QueryClientProvider>,
	);
}

describe("HabitsGroup with the app's queries", () => {
	beforeEach(() => {
		vi.unstubAllGlobals();
		queryClient.clear();
		HTMLElement.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
		HTMLElement.prototype.setPointerCapture = vi.fn();
		HTMLElement.prototype.releasePointerCapture = vi.fn();
		HTMLElement.prototype.scrollIntoView = vi.fn();
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 11, 21, 9, 0, 0));
	});

	afterEach(() => {
		vi.useRealTimers();
		queryClient.clear();
	});

	it("after a Check-in, invalidates the Streaks the Habits page reads and the Check-ins the calendar strip reads", async () => {
		const { requests } = stubServer(initialHabits);
		// The queries the Habits page and the calendar hold, as they hold them.
		queryClient.setQueryData(STREAKS.queryKey, {});
		queryClient.setQueryData(CHECK_INS.queryKey, []);
		const { user } = renderConnected();
		await screen.findByText("Meditate");
		expect(queryClient.getQueryState(STREAKS.queryKey)?.isInvalidated).toBe(
			false,
		);
		expect(queryClient.getQueryState(CHECK_INS.queryKey)?.isInvalidated).toBe(
			false,
		);

		await user.click(
			screen.getByRole("checkbox", { name: "Check in Meditate today" }),
		);

		await waitFor(() =>
			expect(queryClient.getQueryState(STREAKS.queryKey)?.isInvalidated).toBe(
				true,
			),
		);
		expect(queryClient.getQueryState(CHECK_INS.queryKey)?.isInvalidated).toBe(
			true,
		);
		// The Check-in itself went to the same route the Habits page uses, which
		// is what the API tests show is logged in the activity log.
		expect(requests.filter((r) => r.url === "/api/habits/check-ins")).toEqual([
			{
				method: "POST",
				url: "/api/habits/check-ins",
				body: { habitId: "h1", date: "2026-12-21", today: "2026-12-21" },
			},
		]);
	});

	it("saving the Edit Habit dialog updates the row", async () => {
		const { requests } = stubServer(initialHabits);
		const { user } = renderConnected();
		await screen.findByText("Meditate");

		await user.click(screen.getByText("Meditate"));
		const dialog = await screen.findByRole("dialog");
		const title = within(dialog).getByLabelText("Title");
		await user.clear(title);
		await user.type(title, "Meditate daily");
		await user.click(within(dialog).getByRole("button", { name: "Save" }));

		expect(await screen.findByText("Meditate daily")).toBeInTheDocument();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(requests.find((r) => r.method === "PUT")).toEqual({
			method: "PUT",
			url: "/api/habits",
			body: { id: "h1", title: "Meditate daily" },
		});
	});
});

import { vi } from "vitest";

// The calendar's month atom reads the device clock when its module loads, so
// the clock is set before the imports below run: 09:00 local on 21 Dec 2026.
vi.hoisted(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2026, 11, 21, 9, 0, 0));
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { milestoneToEditAtom } from "@/lib/atoms";
import {
	habitCheckInsQuery,
	habitStreaksQuery,
	habitsQuery,
} from "@/lib/queries";
import {
	createHabit,
	createMilestone,
	createTask,
	resetCounters,
} from "@/test/fixtures";
import { fireEvent, render, screen, waitFor, within } from "@/test/test-utils";
import type {
	Habit,
	HabitCheckIn,
	MilestoneWithLinks,
	Task,
	Vacation,
} from "@/types";
import { UpcomingClient } from "../upcoming-client";

const MEDITATE = createHabit({
	id: "h1",
	title: "Meditate",
	emoji: "🧘",
	orderNum: 0,
	createdAt: new Date(2026, 11, 20),
});
const READ = createHabit({
	id: "h2",
	title: "Read",
	emoji: "📚",
	orderNum: 1,
});
const STRETCH = createHabit({
	id: "h3",
	title: "Stretch",
	emoji: "🤸",
	orderNum: 2,
	status: "frozen",
});
const RUN = createHabit({
	id: "h4",
	title: "Run",
	emoji: "🏃",
	orderNum: 3,
	status: "archived",
});
const HABITS = [MEDITATE, READ, STRETCH, RUN];

interface Call {
	url: string;
	method: string;
	body?: Record<string, unknown>;
}

/** The HTTP boundary: the Check-ins the server holds, and a log of every call. */
function stubApi(
	options: { checkIns?: HabitCheckIn[]; failWrites?: boolean } = {},
) {
	const calls: Call[] = [];
	let stored = [...(options.checkIns ?? [])];
	// While held, a request waits for its gate before the server answers. A
	// read answers with what the server held when the read was made.
	const gates = {
		reads: null as Promise<void> | null,
		writes: null as Promise<void> | null,
	};
	const opens: Record<"reads" | "writes", () => void> = {
		reads: () => {},
		writes: () => {},
	};
	const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
		const method = init?.method ?? "GET";
		calls.push({
			url,
			method,
			body: init?.body ? JSON.parse(init.body as string) : undefined,
		});
		if (method === "GET" && url.startsWith("/api/habits/check-ins")) {
			const snapshot = [...stored];
			if (gates.reads) await gates.reads;
			return { ok: true, json: async () => ({ checkIns: snapshot }) };
		}
		if (gates.writes) await gates.writes;
		if (options.failWrites) return { ok: false, json: async () => ({}) };
		// A successful write changes what the server holds, as the real one does.
		if (method === "POST") {
			const { habitId, date } = JSON.parse(init?.body as string);
			stored = [...stored, { habitId, date }];
		}
		if (method === "DELETE") {
			const query = new URL(url, "http://localhost").searchParams;
			stored = stored.filter(
				(c) =>
					!(c.habitId === query.get("habitId") && c.date === query.get("date")),
			);
		}
		return { ok: true, json: async () => ({}) };
	});
	vi.stubGlobal("fetch", fetchMock);
	return {
		calls,
		writes: () => calls.filter((c) => c.method !== "GET"),
		reads: () => calls.filter((c) => c.method === "GET"),
		/** Make later reads or writes wait until `release` is called. */
		hold: (kind: "reads" | "writes") => {
			gates[kind] = new Promise<void>((resolve) => {
				opens[kind] = resolve;
			});
		},
		release: (kind: "reads" | "writes") => {
			opens[kind]();
			gates[kind] = null;
		},
	};
}

type UpcomingProps = {
	habits?: Habit[];
	tasks?: Task[];
	milestones?: MilestoneWithLinks[];
	vacations?: Vacation[];
};

function upcomingElement(queryClient: QueryClient, props: UpcomingProps) {
	return (
		<QueryClientProvider client={queryClient}>
			<UpcomingClient
				tasks={props.tasks ?? []}
				projects={[]}
				milestones={props.milestones ?? []}
				habits={props.habits ?? HABITS}
				vacations={props.vacations ?? []}
			/>
			<MilestoneProbe />
		</QueryClientProvider>
	);
}

function renderUpcoming(props: UpcomingProps = {}) {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false, staleTime: 0 } },
	});
	const utils = render(upcomingElement(queryClient, props));
	return {
		queryClient,
		/** Render again with other props, as the route does when the Habits change. */
		update: (next: UpcomingProps) =>
			utils.rerender(upcomingElement(queryClient, next)),
		...utils,
	};
}

/** Shows which Milestone the app was asked to open for editing. */
function MilestoneProbe() {
	const milestone = useAtomValue(milestoneToEditAtom);
	return <output data-testid="milestone-to-edit">{milestone?.id ?? ""}</output>;
}

const dayButton = (label: string) =>
	screen.getByRole("button", { name: `Habits on ${label}` });

describe("UpcomingClient: Habits on the calendar", () => {
	beforeEach(() => {
		resetCounters();
		vi.unstubAllGlobals();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	describe("the emoji strip", () => {
		it("shows the emoji of every Habit checked in on a day, in the Habits' stored order", async () => {
			// The server lists READ before MEDITATE; the strip follows stored order.
			stubApi({
				checkIns: [
					{ habitId: "h2", date: "2026-12-05" },
					{ habitId: "h1", date: "2026-12-05" },
					{ habitId: "h2", date: "2026-12-06" },
				],
			});
			renderUpcoming();

			await waitFor(() =>
				expect(dayButton("December 5th, 2026")).toHaveTextContent("🧘📚"),
			);
			expect(dayButton("December 6th, 2026")).toHaveTextContent("📚");
			expect(dayButton("December 6th, 2026")).not.toHaveTextContent("🧘");
			// A day with no Check-in shows an empty strip, not a stray emoji.
			expect(dayButton("December 7th, 2026").textContent).toBe("");
		});

		it("shows a flag emoji in the strip of a day it was checked in", async () => {
			const japanese = createHabit({
				id: "h9",
				title: "Japanese",
				emoji: "🇯🇵",
				orderNum: 4,
			});
			stubApi({ checkIns: [{ habitId: "h9", date: "2026-12-05" }] });
			renderUpcoming({ habits: [...HABITS, japanese] });

			await waitFor(() =>
				expect(dayButton("December 5th, 2026")).toHaveTextContent("🇯🇵"),
			);
		});

		it("follows a new Habit order as soon as the Habits arrive in it", async () => {
			stubApi({
				checkIns: [
					{ habitId: "h1", date: "2026-12-05" },
					{ habitId: "h2", date: "2026-12-05" },
				],
			});
			const { update } = renderUpcoming();
			await waitFor(() =>
				expect(dayButton("December 5th, 2026")).toHaveTextContent("🧘📚"),
			);

			// The user dragged Read above Meditate on the Habits page.
			update({ habits: [READ, MEDITATE, STRETCH, RUN] });

			expect(dayButton("December 5th, 2026")).toHaveTextContent("📚🧘");
		});

		it("shows Check-ins of Frozen and Archived Habits too", async () => {
			stubApi({
				checkIns: [
					{ habitId: "h3", date: "2026-12-08" },
					{ habitId: "h4", date: "2026-12-08" },
				],
			});
			renderUpcoming();
			await waitFor(() =>
				expect(dayButton("December 8th, 2026")).toHaveTextContent("🤸🏃"),
			);
		});

		it("reads the Check-ins of the visible month only, and again for the next month", async () => {
			const api = stubApi();
			const { user } = renderUpcoming();

			await waitFor(() => expect(api.reads()).toHaveLength(1));
			expect(api.reads()[0].url).toBe(
				"/api/habits/check-ins?from=2026-12-01&to=2026-12-31",
			);

			await user.click(screen.getByRole("button", { name: "Next month" }));
			await waitFor(() => expect(api.reads()).toHaveLength(2));
			expect(api.reads()[1].url).toBe(
				"/api/habits/check-ins?from=2027-01-01&to=2027-01-31",
			);
		});
	});

	describe("tapping a day", () => {
		it("lists every Habit with its Check-in state for that date, Frozen and Archived included", async () => {
			stubApi({ checkIns: [{ habitId: "h2", date: "2026-12-05" }] });
			const { user } = renderUpcoming();
			await waitFor(() =>
				expect(dayButton("December 5th, 2026")).toHaveTextContent("📚"),
			);

			await user.click(dayButton("December 5th, 2026"));

			const meditate = await screen.findByRole("button", { name: /Meditate/ });
			expect(meditate).toHaveAttribute("aria-pressed", "false");
			expect(screen.getByRole("button", { name: /Read/ })).toHaveAttribute(
				"aria-pressed",
				"true",
			);
			const stretch = screen.getByRole("button", { name: /Stretch/ });
			expect(stretch).toHaveTextContent("frozen");
			expect(screen.getByRole("button", { name: /Run/ })).toHaveTextContent(
				"archived",
			);
		});

		it("checking a Habit POSTs that date with the device's today, and shows it in the strip", async () => {
			const api = stubApi();
			const { user } = renderUpcoming();
			await waitFor(() => expect(api.reads()).toHaveLength(1));

			await user.click(dayButton("December 5th, 2026"));
			await user.click(await screen.findByRole("button", { name: /Meditate/ }));

			await waitFor(() => expect(api.writes()).toHaveLength(1));
			expect(api.writes()[0]).toMatchObject({
				url: "/api/habits/check-ins",
				method: "POST",
				body: { habitId: "h1", date: "2026-12-05", today: "2026-12-21" },
			});
			expect(screen.getByRole("button", { name: /Meditate/ })).toHaveAttribute(
				"aria-pressed",
				"true",
			);
			expect(dayButton("December 5th, 2026")).toHaveTextContent("🧘");
		});

		it("unchecking a Habit DELETEs the Check-in for that date", async () => {
			const api = stubApi({
				checkIns: [{ habitId: "h2", date: "2026-12-05" }],
			});
			const { user } = renderUpcoming();
			await waitFor(() =>
				expect(dayButton("December 5th, 2026")).toHaveTextContent("📚"),
			);

			await user.click(dayButton("December 5th, 2026"));
			await user.click(await screen.findByRole("button", { name: /Read/ }));

			await waitFor(() => expect(api.writes()).toHaveLength(1));
			expect(api.writes()[0].method).toBe("DELETE");
			expect(api.writes()[0].url).toBe(
				"/api/habits/check-ins?habitId=h2&date=2026-12-05&today=2026-12-21",
			);
			expect(dayButton("December 5th, 2026")).not.toHaveTextContent("📚");
		});

		it("can check in today itself", async () => {
			const api = stubApi();
			const { user } = renderUpcoming();
			await waitFor(() => expect(api.reads()).toHaveLength(1));

			await user.click(dayButton("December 21st, 2026"));
			await user.click(await screen.findByRole("button", { name: /Read/ }));

			await waitFor(() => expect(api.writes()).toHaveLength(1));
			expect(api.writes()[0].body).toMatchObject({
				date: "2026-12-21",
				today: "2026-12-21",
			});
		});

		it("offers a date before the Habit was created and POSTs it (backfill)", async () => {
			// MEDITATE was created on 20 Dec 2026.
			const api = stubApi();
			const { user } = renderUpcoming();
			await waitFor(() => expect(api.reads()).toHaveLength(1));

			await user.click(dayButton("December 1st, 2026"));
			await user.click(await screen.findByRole("button", { name: /Meditate/ }));

			await waitFor(() => expect(api.writes()).toHaveLength(1));
			expect(api.writes()[0].body).toMatchObject({
				habitId: "h1",
				date: "2026-12-01",
			});
			expect(dayButton("December 1st, 2026")).toHaveTextContent("🧘");
		});

		it("reverts the row and the strip when the request fails", async () => {
			const api = stubApi({ failWrites: true });
			const { user } = renderUpcoming();
			await waitFor(() => expect(api.reads()).toHaveLength(1));

			await user.click(dayButton("December 5th, 2026"));
			await user.click(await screen.findByRole("button", { name: /Meditate/ }));

			await waitFor(() => expect(api.writes()).toHaveLength(1));
			await waitFor(() =>
				expect(screen.getByRole("button", { name: /Meditate/ })).toBeEnabled(),
			);
			expect(screen.getByRole("button", { name: /Meditate/ })).toHaveAttribute(
				"aria-pressed",
				"false",
			);
			expect(dayButton("December 5th, 2026")).not.toHaveTextContent("🧘");
		});
	});

	describe("future days", () => {
		it("does not offer a picker for days after today", async () => {
			const api = stubApi();
			renderUpcoming();
			await waitFor(() => expect(api.reads()).toHaveLength(1));

			expect(
				screen.queryByRole("button", { name: "Habits on December 22nd, 2026" }),
			).not.toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: "Habits on December 31st, 2026" }),
			).not.toBeInTheDocument();
			// Today and yesterday are offered.
			expect(dayButton("December 21st, 2026")).toBeInTheDocument();
			expect(dayButton("December 20th, 2026")).toBeInTheDocument();
		});

		it("offers no day at all in a month that is entirely in the future", async () => {
			const api = stubApi();
			const { user } = renderUpcoming();
			await user.click(screen.getByRole("button", { name: "Next month" }));
			await waitFor(() => expect(api.reads()).toHaveLength(2));
			expect(
				screen.queryAllByRole("button", { name: /^Habits on / }),
			).toHaveLength(0);
		});
	});

	describe("after a toggle", () => {
		it("invalidates the Streaks that Today and the Habits page read, and the Habits", async () => {
			const api = stubApi();
			const { user, queryClient } = renderUpcoming();
			// The queries Today (routes/_main/index.tsx) and the Habits page
			// (routes/_main/habits.tsx) hold, as they hold them.
			const streaks = habitStreaksQuery("2026-12-21");
			queryClient.setQueryData(streaks.queryKey, {});
			queryClient.setQueryData(habitsQuery().queryKey, HABITS);
			await waitFor(() => expect(api.reads()).toHaveLength(1));
			expect(queryClient.getQueryState(streaks.queryKey)?.isInvalidated).toBe(
				false,
			);

			await user.click(dayButton("December 5th, 2026"));
			await user.click(await screen.findByRole("button", { name: /Meditate/ }));

			await waitFor(() =>
				expect(queryClient.getQueryState(streaks.queryKey)?.isInvalidated).toBe(
					true,
				),
			);
			expect(
				queryClient.getQueryState(habitsQuery().queryKey)?.isInvalidated,
			).toBe(true);
		});

		it("refetches the visible month's Check-ins, so the strip shows the server's answer", async () => {
			const api = stubApi();
			const { user, queryClient } = renderUpcoming();
			await waitFor(() => expect(api.reads()).toHaveLength(1));

			await user.click(dayButton("December 5th, 2026"));
			await user.click(await screen.findByRole("button", { name: /Meditate/ }));

			await waitFor(() => expect(api.reads()).toHaveLength(2));
			expect(
				queryClient.getQueryData(
					habitCheckInsQuery("2026-12-01", "2026-12-31").queryKey,
				),
			).toEqual([{ habitId: "h1", date: "2026-12-05" }]);
			expect(dayButton("December 5th, 2026")).toHaveTextContent("🧘");
		});

		it("a refetch from an earlier toggle that lands late does not wipe a later toggle still in flight", async () => {
			const api = stubApi();
			const { user, queryClient } = renderUpcoming();
			await waitFor(() => expect(api.reads()).toHaveLength(1));
			const key = habitCheckInsQuery("2026-12-01", "2026-12-31").queryKey;

			// Toggle one: it saves, then refetches. That refetch is slow, and it
			// answers with what the server held when it was made: only Meditate.
			api.hold("reads");
			await user.click(dayButton("December 5th, 2026"));
			await user.click(await screen.findByRole("button", { name: /Meditate/ }));
			await waitFor(() => expect(api.reads()).toHaveLength(2));

			// Toggle two is still saving when the slow refetch lands.
			api.hold("writes");
			await user.click(screen.getByRole("button", { name: /Read/ }));
			await waitFor(() => expect(api.writes()).toHaveLength(2));
			expect(dayButton("December 5th, 2026")).toHaveTextContent("🧘📚");

			api.release("reads");
			await waitFor(() =>
				expect(queryClient.getQueryState(key)?.fetchStatus).toBe("idle"),
			);
			expect(dayButton("December 5th, 2026")).toHaveTextContent("🧘📚");

			// When the save lands, the server agrees.
			api.release("writes");
			await waitFor(() => expect(api.reads()).toHaveLength(3));
			await waitFor(() =>
				expect(queryClient.getQueryData(key)).toEqual(
					expect.arrayContaining([
						{ habitId: "h1", date: "2026-12-05" },
						{ habitId: "h2", date: "2026-12-05" },
					]),
				),
			);
			expect(dayButton("December 5th, 2026")).toHaveTextContent("🧘📚");
		});

		it("also invalidates after a failed request, so the strip falls back to the server", async () => {
			const api = stubApi({ failWrites: true });
			const { user, queryClient } = renderUpcoming();
			const streaks = habitStreaksQuery("2026-12-21");
			queryClient.setQueryData(streaks.queryKey, {});
			await waitFor(() => expect(api.reads()).toHaveLength(1));

			await user.click(dayButton("December 5th, 2026"));
			await user.click(await screen.findByRole("button", { name: /Meditate/ }));

			await waitFor(() =>
				expect(queryClient.getQueryState(streaks.queryKey)?.isInvalidated).toBe(
					true,
				),
			);
		});
	});

	describe("tasks and milestones", () => {
		const task = createTask({
			title: "Plan the week",
			planDate: new Date(2026, 11, 5),
		});
		const milestone = createMilestone({
			title: "Ship it",
			targetDate: new Date(2026, 11, 9),
		});

		it("still shows task and milestone items in their day cells next to the emoji strip", async () => {
			stubApi({ checkIns: [{ habitId: "h1", date: "2026-12-05" }] });
			renderUpcoming({ tasks: [task], milestones: [milestone] });

			await waitFor(() =>
				expect(dayButton("December 5th, 2026")).toHaveTextContent("🧘"),
			);
			expect(screen.getByText("Plan the week")).toBeInTheDocument();
			expect(screen.getByText("Ship it")).toBeInTheDocument();
			// The task sits in the same cell as that day's strip.
			const cell = dayButton("December 5th, 2026").closest("div.relative");
			expect(
				within(cell as HTMLElement).getByText("Plan the week"),
			).toBeInTheDocument();
		});

		it("clicking a milestone still opens it for editing, and does not open the Habit picker", async () => {
			stubApi();
			const { user } = renderUpcoming({ milestones: [milestone] });
			expect(screen.getByTestId("milestone-to-edit").textContent).toBe("");

			await user.click(screen.getByText("Ship it"));

			expect(screen.getByTestId("milestone-to-edit")).toHaveTextContent(
				milestone.id,
			);
			expect(
				screen.queryByRole("button", { name: /Meditate/ }),
			).not.toBeInTheDocument();
		});

		it("a task's context menu still offers Complete Task", async () => {
			stubApi();
			renderUpcoming({ tasks: [task] });
			fireEvent.contextMenu(screen.getByText("Plan the week"));
			expect(await screen.findByText("Complete Task")).toBeInTheDocument();
			expect(screen.getByText("Delete Task")).toBeInTheDocument();
		});
	});

	describe("Vacation days", () => {
		// Today is 21 Dec 2026, so this Vacation has past days, today and future days.
		const trip: Vacation = {
			id: "v1",
			title: "Chiang Mai",
			startDate: "2026-12-18",
			endDate: "2026-12-24",
		};
		const markers = () =>
			screen.queryAllByRole("img", { name: /^Vacation on / });
		const marker = (label: string) =>
			screen.getByRole("img", { name: `Vacation on ${label}` });

		it("marks every day of a Vacation with 🏖️, past, today and future, and no other day", async () => {
			const api = stubApi();
			renderUpcoming({ vacations: [trip] });
			await waitFor(() => expect(api.reads()).toHaveLength(1));

			expect(markers().map((m) => m.getAttribute("aria-label"))).toEqual([
				"Vacation on December 18th, 2026",
				"Vacation on December 19th, 2026",
				"Vacation on December 20th, 2026",
				"Vacation on December 21st, 2026",
				"Vacation on December 22nd, 2026",
				"Vacation on December 23rd, 2026",
				"Vacation on December 24th, 2026",
			]);
			for (const m of markers()) expect(m).toHaveTextContent("🏖️");
		});

		it("marks a past day with no Check-ins, and a future day that offers no picker", async () => {
			const api = stubApi();
			renderUpcoming({ vacations: [trip] });
			await waitFor(() => expect(api.reads()).toHaveLength(1));

			// 19 Dec: past, nothing checked in. The picker is there and its strip is empty.
			expect(marker("December 19th, 2026")).toBeInTheDocument();
			expect(dayButton("December 19th, 2026").textContent).toBe("");
			// 23 Dec: after today, so no picker, and the marker still shows.
			expect(marker("December 23rd, 2026")).toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: "Habits on December 23rd, 2026" }),
			).not.toBeInTheDocument();
		});

		it("marks no day before the Vacation starts or after it ends", async () => {
			const api = stubApi();
			renderUpcoming({ vacations: [trip] });
			await waitFor(() => expect(api.reads()).toHaveLength(1));

			for (const label of [
				"December 17th, 2026",
				"December 25th, 2026",
				"December 1st, 2026",
				"December 31st, 2026",
			]) {
				expect(
					screen.queryByRole("img", { name: `Vacation on ${label}` }),
				).not.toBeInTheDocument();
			}
		});

		it("marks a one-day Vacation on that day only", async () => {
			const api = stubApi();
			renderUpcoming({
				vacations: [
					{ ...trip, startDate: "2026-12-30", endDate: "2026-12-30" },
				],
			});
			await waitFor(() => expect(api.reads()).toHaveLength(1));
			expect(markers()).toHaveLength(1);
			expect(marker("December 30th, 2026")).toBeInTheDocument();
		});

		it("marks the days of both months of a Vacation that runs into the next month", async () => {
			const api = stubApi();
			const { user } = renderUpcoming({
				vacations: [
					{ ...trip, startDate: "2026-12-29", endDate: "2027-01-02" },
				],
			});
			await waitFor(() => expect(api.reads()).toHaveLength(1));
			expect(markers()).toHaveLength(3); // 29, 30, 31 Dec

			await user.click(screen.getByRole("button", { name: "Next month" }));
			await waitFor(() => expect(api.reads()).toHaveLength(2));
			expect(markers().map((m) => m.getAttribute("aria-label"))).toEqual([
				"Vacation on January 1st, 2027",
				"Vacation on January 2nd, 2027",
			]);
		});

		it("marks the days of every Vacation", async () => {
			const api = stubApi();
			renderUpcoming({
				vacations: [
					{ ...trip, id: "a", startDate: "2026-12-02", endDate: "2026-12-03" },
					{ ...trip, id: "b", startDate: "2026-12-10", endDate: "2026-12-10" },
				],
			});
			await waitFor(() => expect(api.reads()).toHaveLength(1));
			expect(markers()).toHaveLength(3);
		});

		it("shows no marker with no Vacation", async () => {
			const api = stubApi();
			renderUpcoming({ vacations: [] });
			await waitFor(() => expect(api.reads()).toHaveLength(1));
			expect(markers()).toHaveLength(0);
		});

		it("marks Vacation days even without Habits", async () => {
			const api = stubApi();
			renderUpcoming({ habits: [], vacations: [trip] });
			await waitFor(() => expect(api.reads()).toHaveLength(1));
			expect(markers()).toHaveLength(7);
		});

		it("keeps the picker and the emoji strip of a Vacation day working", async () => {
			stubApi({ checkIns: [{ habitId: "h1", date: "2026-12-20" }] });
			const { user } = renderUpcoming({ vacations: [trip] });

			await waitFor(() =>
				expect(dayButton("December 20th, 2026")).toHaveTextContent("🧘"),
			);
			await user.click(dayButton("December 20th, 2026"));
			expect(
				await screen.findByRole("button", { name: /Meditate/ }),
			).toHaveAttribute("aria-pressed", "true");
		});

		it("puts the marker and the emoji strip on one non-wrapping row, so a phone-width cell gains no line", async () => {
			stubApi({
				checkIns: [
					{ habitId: "h1", date: "2026-12-20" },
					{ habitId: "h2", date: "2026-12-20" },
					{ habitId: "h3", date: "2026-12-20" },
					{ habitId: "h4", date: "2026-12-20" },
				],
			});
			renderUpcoming({ vacations: [trip] });
			await waitFor(() =>
				expect(dayButton("December 20th, 2026")).toHaveTextContent("🧘📚🤸🏃"),
			);

			const m = marker("December 20th, 2026");
			const row = m.parentElement as HTMLElement;
			// One flex row that never wraps; the marker never shrinks away.
			expect(row).toHaveClass("flex");
			expect(row).not.toHaveClass("flex-wrap");
			expect(m).toHaveClass("shrink-0", "leading-5");
			// The strip's side may shrink (min-w-0) and still cuts to one line.
			const stripSide = dayButton("December 20th, 2026").parentElement;
			expect(stripSide?.parentElement).toBe(row);
			expect(stripSide).toHaveClass("min-w-0", "flex-1");
			const strip = dayButton("December 20th, 2026").querySelector(
				"[aria-hidden='true']",
			);
			expect(strip).toHaveClass("truncate", "whitespace-nowrap", "leading-5");
		});

		it("offers no control to create, edit or delete a Vacation", async () => {
			const api = stubApi();
			renderUpcoming({ vacations: [trip] });
			await waitFor(() => expect(api.reads()).toHaveLength(1));
			expect(
				screen.queryByRole("button", { name: /vacation/i }),
			).not.toBeInTheDocument();
			for (const m of markers()) expect(m.closest("button, a")).toBeNull();
			expect(api.writes()).toHaveLength(0);
		});
	});

	describe("without Habits", () => {
		it("shows the calendar with no strip or picker", async () => {
			const api = stubApi();
			renderUpcoming({ habits: [], tasks: [] });
			await waitFor(() => expect(api.reads()).toHaveLength(1));
			expect(
				screen.queryAllByRole("button", { name: /^Habits on / }),
			).toHaveLength(0);
			expect(screen.getByText("21")).toBeInTheDocument();
		});
	});
});

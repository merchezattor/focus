import {
	QueryClient,
	QueryClientProvider,
	useQuery,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import {
	habitCheckInsQuery,
	habitStreaksQuery,
	habitsQuery,
} from "@/lib/queries";
import { createGoal, createHabit, createHabitStreak } from "@/test/fixtures";
import { render, screen, waitFor, within } from "@/test/test-utils";
import type { Habit } from "@/types";
import { HabitsPageClient } from "../HabitsPageClient";

const habits = [
	createHabit({ id: "h1", title: "Meditate", emoji: "🧘", status: "working" }),
	createHabit({ id: "h2", title: "Read", emoji: "📚", status: "frozen" }),
	createHabit({ id: "h3", title: "Run", emoji: "🏃", status: "archived" }),
];
const goals = [createGoal({ id: "goal-1", name: "Be healthy" })];
const streaks = {
	h1: createHabitStreak({ streak: 12, longestStreak: 20, checkInCount: 37 }),
	h2: createHabitStreak({ streak: 3, longestStreak: 8, checkInCount: 1 }),
	h3: createHabitStreak({ streak: 0, longestStreak: 9, checkInCount: 0 }),
};

function renderPage(
	props: Partial<React.ComponentProps<typeof HabitsPageClient>> = {},
) {
	return render(
		<QueryClientProvider client={new QueryClient()}>
			<SidebarProvider>
				<HabitsPageClient
					habits={habits}
					goals={goals}
					streaks={streaks}
					{...props}
				/>
			</SidebarProvider>
		</QueryClientProvider>,
	);
}

/** The route's job: read the Habits from the shared query and pass them down. */
function ConnectedPage() {
	const { data } = useQuery(habitsQuery());
	return data ? (
		<SidebarProvider>
			<HabitsPageClient habits={data} goals={goals} streaks={streaks} />
		</SidebarProvider>
	) : null;
}

/**
 * The HTTP boundary for the drag tests: a server that holds the Habits in the
 * order last saved, answers GET with it, and logs every PUT of the order.
 */
function stubOrderApi(
	options: {
		/** The save is refused: with this status, or 500 for `true`. */
		failSave?: boolean | 409;
		initial?: Habit[];
		/** A streaks read waits for `releaseStreaks` before the server answers. */
		holdStreaks?: boolean;
	} = {},
) {
	let stored: Habit[] = [...(options.initial ?? habits)];
	const saves: string[][] = [];
	/** Every read of a Habit query other than the Habits list. */
	const otherReads: string[] = [];
	let releaseStreaks = () => {};
	const streaksGate = options.holdStreaks
		? new Promise<void>((resolve) => {
				releaseStreaks = resolve;
			})
		: null;
	const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
		if (url === "/api/habits/order" && init?.method === "PUT") {
			const ids = (JSON.parse(String(init.body)) as { ids: string[] }).ids;
			saves.push(ids);
			if (options.failSave) {
				const status = options.failSave === 409 ? 409 : 500;
				return { ok: false, status, json: async () => ({}) };
			}
			stored = ids.map((id) => stored.find((x) => x.id === id) as Habit);
			return { ok: true, json: async () => ({ habits: stored }) };
		}
		if (url === "/api/habits") {
			return { ok: true, json: async () => ({ habits: stored }) };
		}
		if (url.startsWith("/api/habits/streaks")) {
			otherReads.push(url);
			await streaksGate;
			return { ok: true, json: async () => ({ streaks: {} }) };
		}
		if (url.startsWith("/api/habits/check-ins")) {
			otherReads.push(url);
			return { ok: true, json: async () => ({ checkIns: [] }) };
		}
		throw new Error(`unexpected request ${init?.method ?? "GET"} ${url}`);
	});
	vi.stubGlobal("fetch", fetchMock);
	return {
		saves,
		fetchMock,
		otherReads,
		releaseStreaks: () => releaseStreaks(),
	};
}

const STREAKS_QUERY = habitStreaksQuery("2026-12-21");
const CHECK_INS_QUERY = habitCheckInsQuery("2026-12-01", "2026-12-31");

/** What Today and the calendar do: keep their own Habit queries observed. */
function OtherHabitQueries() {
	useQuery(STREAKS_QUERY);
	useQuery(CHECK_INS_QUERY);
	return null;
}

/**
 * jsdom has no layout, so every row would sit at 0,0 and dnd-kit's keyboard
 * sensor would find nowhere to move. Give each row a 50px slot by its index,
 * and the list the height of all its rows: the list's rect is what dnd-kit
 * keeps a dragged row inside, so a zero-size list would pin it to the top.
 */
function layOutRows() {
	const rect = (top: number, height: number) => ({
		x: 0,
		y: top,
		top,
		left: 0,
		width: 400,
		height,
		right: 400,
		bottom: top + height,
		toJSON: () => ({}),
	});
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
		function (this: HTMLElement) {
			if (this.tagName === "UL") {
				return rect(0, this.querySelectorAll(":scope > li").length * 50);
			}
			const rows = this.parentElement
				? [...this.parentElement.querySelectorAll(":scope > li")]
				: [];
			const index = rows.indexOf(this);
			return index < 0 ? rect(0, 0) : rect(index * 50, 50);
		},
	);
}

function renderConnectedPage(
	initial: Habit[] = habits,
	options: { observeOtherHabitQueries?: boolean } = {},
) {
	const client = new QueryClient({
		defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
	});
	client.setQueryData(habitsQuery().queryKey, initial);
	if (options.observeOtherHabitQueries) {
		client.setQueryData(STREAKS_QUERY.queryKey, {});
		client.setQueryData(CHECK_INS_QUERY.queryKey, []);
	}
	const view = render(
		<QueryClientProvider client={client}>
			<ConnectedPage />
			{options.observeOtherHabitQueries && <OtherHabitQueries />}
		</QueryClientProvider>,
	);
	return { ...view, client };
}

const rowTitles = () =>
	screen.getAllByTestId("habit-row").map((r) =>
		within(r)
			.getByRole("button", { name: /^Edit / })
			.getAttribute("aria-label")
			?.replace("Edit ", ""),
	);

describe("HabitsPageClient", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	beforeEach(() => {
		vi.unstubAllGlobals();
		HTMLElement.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
		HTMLElement.prototype.setPointerCapture = vi.fn();
		HTMLElement.prototype.releasePointerCapture = vi.fn();
		HTMLElement.prototype.scrollIntoView = vi.fn();
	});

	it("shows the Habits page heading", () => {
		renderPage();
		expect(
			screen.getByRole("heading", { name: "All Habits" }),
		).toBeInTheDocument();
	});

	it("lists each Habit with its emoji, title and status, in the given order", () => {
		renderPage();
		const rows = screen.getAllByTestId("habit-row");
		expect(rows).toHaveLength(3);
		expect(rows[0]).toHaveTextContent("🧘");
		expect(rows[0]).toHaveTextContent("Meditate");
		expect(rows[0]).toHaveTextContent("Working");
		expect(rows[1]).toHaveTextContent("📚");
		expect(rows[1]).toHaveTextContent("Read");
		expect(rows[1]).toHaveTextContent("Frozen");
		expect(rows[2]).toHaveTextContent("🏃");
		expect(rows[2]).toHaveTextContent("Run");
		expect(rows[2]).toHaveTextContent("Archived");
	});

	it("shows a flag emoji on its Habit's row", () => {
		const japanese = createHabit({ id: "h9", title: "Japanese", emoji: "🇯🇵" });
		renderPage({ habits: [japanese] });
		const [row] = screen.getAllByTestId("habit-row");
		expect(row).toHaveTextContent("🇯🇵");
		expect(row).toHaveTextContent("Japanese");
	});

	it("each row shows its current Streak and Longest streak", () => {
		renderPage();
		const rows = screen.getAllByTestId("habit-row");
		expect(rows[0]).toHaveTextContent("Streak 12");
		expect(rows[0]).toHaveTextContent("Longest 20");
		expect(rows[1]).toHaveTextContent("Streak 3");
		expect(rows[1]).toHaveTextContent("Longest 8");
		// An Archived Habit shows 0 but keeps its Longest streak.
		expect(rows[2]).toHaveTextContent("Streak 0");
		expect(rows[2]).toHaveTextContent("Longest 9");
	});

	it("shows 0 for a Habit with no streak data", () => {
		renderPage({ streaks: {} });
		const rows = screen.getAllByTestId("habit-row");
		expect(rows[0]).toHaveTextContent("Streak 0");
		expect(rows[0]).toHaveTextContent("Longest 0");
	});

	it("shows every status by default", () => {
		renderPage();
		expect(screen.getByRole("radio", { name: "All" })).toBeChecked();
		expect(screen.getAllByTestId("habit-row")).toHaveLength(3);
	});

	it.each([
		["Working", ["Meditate"]],
		["Frozen", ["Read"]],
		["Archived", ["Run"]],
	])("filters by status: %s", async (label, titles) => {
		const { user } = renderPage();
		await user.click(screen.getByRole("radio", { name: label }));
		const rows = screen.getAllByTestId("habit-row");
		expect(rows).toHaveLength(titles.length);
		titles.forEach((t, i) => {
			expect(rows[i]).toHaveTextContent(t);
		});
	});

	it("restores every Habit when the filter goes back to All", async () => {
		const { user } = renderPage();
		await user.click(screen.getByRole("radio", { name: "Frozen" }));
		expect(screen.getAllByTestId("habit-row")).toHaveLength(1);
		await user.click(screen.getByRole("radio", { name: "All" }));
		expect(screen.getAllByTestId("habit-row")).toHaveLength(3);
	});

	it("shows an empty state when there are no Habits", () => {
		renderPage({ habits: [] });
		expect(screen.getByText("No habits yet")).toBeInTheDocument();
	});

	it("says so when the filter matches nothing", async () => {
		const { user } = renderPage({ habits: [habits[0]] });
		await user.click(screen.getByRole("radio", { name: "Frozen" }));
		expect(screen.getByText("No habits match this filter")).toBeInTheDocument();
	});

	it("opens the create dialog from Add Habit", async () => {
		const { user } = renderPage();
		await user.click(screen.getByRole("button", { name: /add habit/i }));
		expect(
			await screen.findByRole("heading", { name: "Add Habit" }),
		).toBeInTheDocument();
	});

	it("opens the edit dialog pre-filled from a row", async () => {
		const { user } = renderPage();
		await user.click(screen.getByRole("button", { name: "Edit Read" }));
		expect(
			await screen.findByRole("heading", { name: "Edit Habit" }),
		).toBeInTheDocument();
		expect(screen.getByDisplayValue("Read")).toBeInTheDocument();
	});

	describe("reordering", () => {
		/** Pick a Habit up by its handle, move it `steps` rows up, drop it. */
		async function dragUp(
			user: ReturnType<typeof renderConnectedPage>["user"],
			title: string,
			steps: number,
		) {
			screen.getByRole("button", { name: `Reorder ${title}` }).focus();
			await user.keyboard("[Space]");
			for (let i = 0; i < steps; i++) await user.keyboard("[ArrowUp]");
			await user.keyboard("[Space]");
		}

		it("dragging a Habit with the keyboard moves it and PUTs the full new order", async () => {
			layOutRows();
			const { saves } = stubOrderApi();
			const { user } = renderConnectedPage();
			expect(rowTitles()).toEqual(["Meditate", "Read", "Run"]);

			await dragUp(user, "Run", 2);

			await waitFor(() =>
				expect(rowTitles()).toEqual(["Run", "Meditate", "Read"]),
			);
			await waitFor(() => expect(saves).toEqual([["h3", "h1", "h2"]]));
		});

		it("a reorder updates the shared Habits query that Today and the calendar read", async () => {
			layOutRows();
			stubOrderApi();
			const { user, client } = renderConnectedPage();

			await dragUp(user, "Run", 2);

			await waitFor(() =>
				expect(
					client
						.getQueryData<Habit[]>(habitsQuery().queryKey)
						?.map((h) => h.id),
				).toEqual(["h3", "h1", "h2"]),
			);
		});

		it("dragging under a status filter keeps the hidden Habits in their places", async () => {
			layOutRows();
			const initial = [
				createHabit({ id: "a", title: "Alpha", status: "working" }),
				createHabit({ id: "b", title: "Bravo", status: "frozen" }),
				createHabit({ id: "c", title: "Charlie", status: "working" }),
				createHabit({ id: "d", title: "Delta", status: "working" }),
			];
			const { saves } = stubOrderApi({ initial });
			const { user } = renderConnectedPage(initial);
			await user.click(screen.getByRole("radio", { name: "Working" }));
			expect(rowTitles()).toEqual(["Alpha", "Charlie", "Delta"]);

			await dragUp(user, "Delta", 1);

			// The Working Habits were in slots 0, 2 and 3; Bravo stays in slot 1.
			await waitFor(() => expect(saves).toEqual([["a", "b", "d", "c"]]));
			await waitFor(() =>
				expect(rowTitles()).toEqual(["Alpha", "Delta", "Charlie"]),
			);
		});

		it("puts the Habits back in their old order and says so when the save fails", async () => {
			layOutRows();
			const errorToast = vi.spyOn(toast, "error");
			const { saves } = stubOrderApi({ failSave: true });
			const { user } = renderConnectedPage();

			await dragUp(user, "Run", 2);

			await waitFor(() => expect(saves).toHaveLength(1));
			await waitFor(() =>
				expect(errorToast).toHaveBeenCalledWith("Failed to reorder habits"),
			);
			await waitFor(() =>
				expect(rowTitles()).toEqual(["Meditate", "Read", "Run"]),
			);
		});

		it("says the Habits changed elsewhere, and reloads them, when the server answers 409", async () => {
			layOutRows();
			const errorToast = vi.spyOn(toast, "error");
			// Another device added Stretch since this page loaded.
			const stretch = createHabit({ id: "h4", title: "Stretch", emoji: "🤸" });
			const { saves } = stubOrderApi({
				failSave: 409,
				initial: [...habits, stretch],
			});
			const { user } = renderConnectedPage(habits);

			await dragUp(user, "Run", 2);

			await waitFor(() => expect(saves).toHaveLength(1));
			await waitFor(() =>
				expect(errorToast).toHaveBeenCalledWith(
					"Your Habits changed elsewhere; order reloaded",
				),
			);
			expect(errorToast).not.toHaveBeenCalledWith("Failed to reorder habits");
			await waitFor(() =>
				expect(rowTitles()).toEqual(["Meditate", "Read", "Run", "Stretch"]),
			);
		});

		it("touches only the Habits list, not the streaks or Check-ins queries Today and the calendar read", async () => {
			layOutRows();
			const api = stubOrderApi({ holdStreaks: true });
			const { user, client } = renderConnectedPage(habits, {
				observeOtherHabitQueries: true,
			});
			try {
				// A streaks read is already on its way when the user drags.
				void client.refetchQueries({ queryKey: STREAKS_QUERY.queryKey });
				await waitFor(() => expect(api.otherReads).toHaveLength(1));

				await dragUp(user, "Run", 2);

				await waitFor(() => expect(api.saves).toHaveLength(1));
				// The Habits list was refetched after the save: that call is done.
				await waitFor(() =>
					expect(
						api.fetchMock.mock.calls.filter(([url]) => url === "/api/habits"),
					).toHaveLength(1),
				);
				// The in-flight streaks read was not cancelled, and nothing else
				// under ["habits"] was marked stale or read again.
				expect(client.getQueryState(STREAKS_QUERY.queryKey)?.fetchStatus).toBe(
					"fetching",
				);
				expect(client.getQueryState(CHECK_INS_QUERY.queryKey)).toMatchObject({
					fetchStatus: "idle",
					isInvalidated: false,
				});
				expect(api.otherReads).toHaveLength(1);
			} finally {
				// Never leave the held read pending, whatever failed above.
				api.releaseStreaks();
			}
		});

		it("on a 409 also refreshes the streaks, for a Habit added elsewhere, but not the Check-ins", async () => {
			layOutRows();
			const stretch = createHabit({ id: "h4", title: "Stretch", emoji: "🤸" });
			const api = stubOrderApi({
				failSave: 409,
				initial: [...habits, stretch],
			});
			const { user, client } = renderConnectedPage(habits, {
				observeOtherHabitQueries: true,
			});

			await dragUp(user, "Run", 2);

			await waitFor(() => expect(api.saves).toHaveLength(1));
			await waitFor(() => expect(api.otherReads).toHaveLength(1));
			expect(api.otherReads[0]).toContain("/api/habits/streaks");
			expect(client.getQueryState(CHECK_INS_QUERY.queryKey)).toMatchObject({
				fetchStatus: "idle",
				isInvalidated: false,
			});
		});

		it("on any other failed save leaves the streaks alone", async () => {
			layOutRows();
			const api = stubOrderApi({ failSave: true });
			const { user, client } = renderConnectedPage(habits, {
				observeOtherHabitQueries: true,
			});

			await dragUp(user, "Run", 2);

			await waitFor(() => expect(api.saves).toHaveLength(1));
			// Wait for the list refetch that follows the failure, then look.
			await waitFor(() =>
				expect(
					api.fetchMock.mock.calls.filter(([url]) => url === "/api/habits"),
				).toHaveLength(1),
			);
			expect(api.otherReads).toHaveLength(0);
			expect(client.getQueryState(STREAKS_QUERY.queryKey)?.isInvalidated).toBe(
				false,
			);
		});

		it("gives every row a handle named for its Habit", () => {
			renderPage();
			for (const h of habits) {
				expect(
					screen.getByRole("button", { name: `Reorder ${h.title}` }),
				).toBeInTheDocument();
			}
		});
	});

	describe("hard delete", () => {
		it("asks for confirmation and sends nothing until confirmed", async () => {
			const fetchMock = vi
				.fn()
				.mockResolvedValue({ ok: true, json: async () => ({}) });
			vi.stubGlobal("fetch", fetchMock);
			const { user } = renderPage();

			await user.click(screen.getByRole("button", { name: "Delete Meditate" }));

			const dialog = await screen.findByRole("alertdialog");
			expect(dialog).toHaveTextContent('Delete "Meditate"?');
			expect(dialog).toHaveTextContent("Freeze periods");
			expect(dialog).toHaveTextContent("37 Check-ins");
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("says '1 Check-in' for a single Check-in", async () => {
			vi.stubGlobal("fetch", vi.fn());
			const { user } = renderPage();
			await user.click(screen.getByRole("button", { name: "Delete Read" }));
			const dialog = await screen.findByRole("alertdialog");
			expect(dialog).toHaveTextContent("1 Check-in and");
			expect(dialog).not.toHaveTextContent("1 Check-ins");
		});

		it("says there are no Check-ins when there are none", async () => {
			vi.stubGlobal("fetch", vi.fn());
			const { user } = renderPage();
			await user.click(screen.getByRole("button", { name: "Delete Run" }));
			const dialog = await screen.findByRole("alertdialog");
			expect(dialog).toHaveTextContent("no Check-ins");
		});

		it("Cancel closes the dialog and sends no request", async () => {
			const fetchMock = vi.fn();
			vi.stubGlobal("fetch", fetchMock);
			const { user } = renderPage();

			await user.click(screen.getByRole("button", { name: "Delete Meditate" }));
			const dialog = await screen.findByRole("alertdialog");
			await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

			await waitFor(() =>
				expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
			);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("confirming deletes that Habit by id", async () => {
			const fetchMock = vi
				.fn()
				.mockResolvedValue({ ok: true, json: async () => ({}) });
			vi.stubGlobal("fetch", fetchMock);
			const { user } = renderPage();

			await user.click(screen.getByRole("button", { name: "Delete Read" }));
			const dialog = await screen.findByRole("alertdialog");
			await user.click(within(dialog).getByRole("button", { name: "Delete" }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(fetchMock.mock.calls[0][0]).toBe("/api/habits?id=h2");
			expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
			await waitFor(() =>
				expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
			);
		});

		it("keeps the dialog open when the delete fails", async () => {
			const fetchMock = vi
				.fn()
				.mockResolvedValue({ ok: false, json: async () => ({}) });
			vi.stubGlobal("fetch", fetchMock);
			const { user } = renderPage();

			await user.click(screen.getByRole("button", { name: "Delete Read" }));
			const dialog = await screen.findByRole("alertdialog");
			await user.click(within(dialog).getByRole("button", { name: "Delete" }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(screen.getByRole("alertdialog")).toBeInTheDocument();
		});
	});
});

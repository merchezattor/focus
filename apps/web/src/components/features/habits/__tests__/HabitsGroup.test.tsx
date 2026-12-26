import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGoal, createHabit, createHabitStreak } from "@/test/fixtures";
import { render, screen, waitFor, within } from "@/test/test-utils";
import type { Vacation } from "@/types";
import { HabitsGroup } from "../HabitsGroup";

const habits = [
	createHabit({ id: "h1", title: "Meditate", emoji: "🧘", orderNum: 0 }),
	createHabit({
		id: "h2",
		title: "Read",
		emoji: "📚",
		orderNum: 1,
		description: "Twenty pages of anything that is not a screen",
	}),
	createHabit({
		id: "h3",
		title: "Stretch",
		emoji: "🤸",
		orderNum: 2,
		status: "frozen",
	}),
	createHabit({
		id: "h4",
		title: "Run",
		emoji: "🏃",
		orderNum: 3,
		status: "archived",
	}),
];

const streaks = {
	h1: createHabitStreak({ streak: 12 }),
	h2: createHabitStreak({ streak: 3, checkedInToday: true }),
	h3: createHabitStreak({ streak: 5 }),
	h4: createHabitStreak({ streak: 0, longestStreak: 9 }),
};

const goals = [createGoal({ id: "goal-1", name: "Be healthy" })];

function renderGroup(
	props: Partial<React.ComponentProps<typeof HabitsGroup>> = {},
) {
	return render(
		<HabitsGroup habits={habits} streaks={streaks} goals={goals} {...props} />,
	);
}

const rows = () => screen.getAllByTestId("habit-row");
const row = (title: string) => {
	const found = rows().find((r) => within(r).queryByText(title));
	if (!found) throw new Error(`no row for ${title}`);
	return found;
};
const checkbox = (title: string) =>
	screen.getByRole("checkbox", { name: `Check in ${title} today` });
const chipOf = (title: string) => within(row(title)).getByTestId("streak-chip");
const header = () => screen.getByRole("heading", { name: /^Habits/ });

describe("HabitsGroup", () => {
	beforeEach(() => {
		vi.unstubAllGlobals();
		HTMLElement.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
		HTMLElement.prototype.setPointerCapture = vi.fn();
		HTMLElement.prototype.releasePointerCapture = vi.fn();
		HTMLElement.prototype.scrollIntoView = vi.fn();
		// 09:00 local time on the 21st: the device clock decides the local date.
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 11, 21, 9, 0, 0));
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	describe("which Habits", () => {
		it("lists one row per Working Habit, in the given order", () => {
			renderGroup();
			expect(
				rows().map((r) => within(r).getByTestId("habit-title").textContent),
			).toEqual(["Meditate", "Read"]);
		});

		it("keeps the stored order, not alphabetical", () => {
			renderGroup({
				habits: [
					createHabit({ id: "z", title: "Zen", emoji: "🧘" }),
					createHabit({ id: "a", title: "Art", emoji: "🎨" }),
				],
				streaks: { z: createHabitStreak(), a: createHabitStreak() },
			});
			expect(
				rows().map((r) => within(r).getByTestId("habit-title").textContent),
			).toEqual(["Zen", "Art"]);
		});

		it("hides Frozen and Archived Habits", () => {
			renderGroup();
			expect(screen.queryByText("Stretch")).not.toBeInTheDocument();
			expect(screen.queryByText("Run")).not.toBeInTheDocument();
		});

		it("renders nothing when there are no Working Habits", () => {
			renderGroup({ habits: [habits[2], habits[3]] });
			expect(
				screen.queryByTestId("today-habits-group"),
			).not.toBeInTheDocument();
			expect(screen.queryByRole("heading")).not.toBeInTheDocument();
		});
	});

	describe("the header", () => {
		it("counts the Habits checked in today out of all Working Habits", () => {
			// Meditate is not checked in, Read is; Frozen and Archived do not count.
			renderGroup();
			expect(header()).toHaveTextContent("Habits 1/2");
		});

		it("reads 0/n when nothing is checked in yet", () => {
			renderGroup({ habits: [habits[0]], streaks: { h1: streaks.h1 } });
			expect(header()).toHaveTextContent("Habits 0/1");
		});
	});

	describe("the Vacation chip", () => {
		// The clock is 09:00 local on 21 Dec 2026.
		const vacation = (startDate: string, endDate: string): Vacation => ({
			id: `v-${startDate}`,
			title: null,
			startDate,
			endDate,
		});
		const chip = () => screen.getByTestId("vacation-chip");
		const noChip = () =>
			expect(screen.queryByTestId("vacation-chip")).not.toBeInTheDocument();

		it("shows 🏖️ Vacation until Dec 30 in the header while today is inside a Vacation", () => {
			renderGroup({ vacations: [vacation("2026-12-18", "2026-12-30")] });
			expect(chip()).toHaveTextContent("🏖️ Vacation until Dec 30");
			expect(screen.getByTestId("today-habits-group")).toContainElement(chip());
		});

		it("still shows on the Vacation's last day", () => {
			renderGroup({ vacations: [vacation("2026-12-18", "2026-12-21")] });
			expect(chip()).toHaveTextContent("🏖️ Vacation until Dec 21");
		});

		it("shows on the Vacation's first day", () => {
			renderGroup({ vacations: [vacation("2026-12-21", "2026-12-30")] });
			expect(chip()).toHaveTextContent("🏖️ Vacation until Dec 30");
		});

		it("shows no chip the day after the Vacation ends", () => {
			renderGroup({ vacations: [vacation("2026-12-10", "2026-12-20")] });
			noChip();
		});

		it("shows no chip before the Vacation starts", () => {
			renderGroup({ vacations: [vacation("2026-12-22", "2026-12-30")] });
			noChip();
		});

		it("shows the end date of the Vacation that covers today, not another's", () => {
			renderGroup({
				vacations: [
					vacation("2026-12-01", "2026-12-05"),
					vacation("2026-12-20", "2026-12-23"),
					vacation("2027-01-02", "2027-01-09"),
				],
			});
			expect(chip()).toHaveTextContent("🏖️ Vacation until Dec 23");
		});

		it("shows no chip while the Vacations have not loaded", () => {
			renderGroup({ vacations: undefined });
			noChip();
		});

		it("shows no chip with no Vacation", () => {
			renderGroup({ vacations: [] });
			noChip();
		});

		it("keeps the heading's Habits n/m name", () => {
			renderGroup({ vacations: [vacation("2026-12-18", "2026-12-30")] });
			expect(header()).toHaveTextContent("Habits 1/2");
			expect(header()).not.toHaveTextContent("Vacation");
		});

		describe("west of UTC", () => {
			const originalTz = process.env.TZ;
			afterEach(() => {
				if (originalTz === undefined) delete process.env.TZ;
				else process.env.TZ = originalTz;
			});

			it("shows the end date as the local calendar date, not the day before", () => {
				process.env.TZ = "America/Los_Angeles";
				renderGroup({ vacations: [vacation("2026-12-18", "2026-12-30")] });
				expect(chip()).toHaveTextContent("🏖️ Vacation until Dec 30");
			});
		});

		it("shows no chip and nothing breaks when there are no Working Habits", () => {
			renderGroup({
				habits: [habits[2], habits[3]],
				vacations: [vacation("2026-12-18", "2026-12-30")],
			});
			expect(
				screen.queryByTestId("today-habits-group"),
			).not.toBeInTheDocument();
			noChip();
		});

		it("keeps every Working Habit row and its Streak chip during a Vacation", () => {
			renderGroup({ vacations: [vacation("2026-12-18", "2026-12-30")] });
			expect(rows()).toHaveLength(2);
			expect(chipOf("Meditate")).toHaveTextContent("🔥 12");
			expect(chipOf("Read")).toHaveTextContent("🔥 3");
			expect(checkbox("Meditate")).not.toBeChecked();
			expect(checkbox("Read")).toBeChecked();
		});

		it("still checks a Habit in during a Vacation, with today's date", async () => {
			const fetchMock = vi
				.fn()
				.mockResolvedValue({ ok: true, json: async () => ({}) });
			vi.stubGlobal("fetch", fetchMock);
			const { user } = renderGroup({
				vacations: [vacation("2026-12-18", "2026-12-30")],
			});

			await user.click(checkbox("Meditate"));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(fetchMock.mock.calls[0][0]).toBe("/api/habits/check-ins");
			expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
				habitId: "h1",
				date: "2026-12-21",
				today: "2026-12-21",
			});
			expect(chipOf("Meditate")).toHaveTextContent("🔥 13");
			expect(checkbox("Meditate")).toBeChecked();
		});

		it("offers no control to create, edit or delete a Vacation", () => {
			renderGroup({ vacations: [vacation("2026-12-18", "2026-12-30")] });
			expect(chip().closest("button, a")).toBeNull();
			expect(screen.queryByRole("button", { name: /vacation/i })).toBeNull();
		});
	});

	describe("a row", () => {
		it("shows a checkbox, the emoji and the title", () => {
			renderGroup();
			const meditate = row("Meditate");
			expect(within(meditate).getByRole("checkbox")).toBeInTheDocument();
			expect(meditate).toHaveTextContent("🧘");
			expect(within(meditate).getByText("Meditate")).toBeInTheDocument();
		});

		it("shows a flag emoji on its row", () => {
			renderGroup({
				habits: [createHabit({ id: "h9", title: "Japanese", emoji: "🇯🇵" })],
				streaks: {},
			});
			expect(row("Japanese")).toHaveTextContent("🇯🇵");
		});

		it("shows the description on one muted line that is cut when long", () => {
			renderGroup();
			const description = within(row("Read")).getByTestId("habit-description");
			expect(description).toHaveTextContent(
				"Twenty pages of anything that is not a screen",
			);
			// `truncate` is the "…": one line, overflow hidden, ellipsis.
			expect(description).toHaveClass("truncate", "text-muted-foreground");
		});

		it("has no second line for a Habit without a description", () => {
			renderGroup();
			expect(
				within(row("Meditate")).queryByTestId("habit-description"),
			).not.toBeInTheDocument();
		});
	});

	describe("the Streak chip", () => {
		it("shows 🔥 and the Streak", () => {
			renderGroup();
			expect(chipOf("Meditate")).toHaveTextContent("🔥 12");
		});

		it("shows a muted Start instead of 🔥 0", () => {
			renderGroup({
				habits: [habits[0]],
				streaks: { h1: createHabitStreak({ streak: 0 }) },
			});
			const chip = chipOf("Meditate");
			expect(chip).toHaveTextContent(/^Start$/);
			expect(chip).toHaveClass("text-muted-foreground");
		});

		it("shows Start for a Habit with no streak data yet", () => {
			renderGroup({ habits: [habits[0]], streaks: {} });
			expect(chipOf("Meditate")).toHaveTextContent(/^Start$/);
		});

		it("is grey and outlined before today's Check-in, never destructive", () => {
			renderGroup();
			const chip = chipOf("Meditate");
			expect(chip).toHaveAttribute("data-state", "pending");
			expect(chip).toHaveAttribute("data-variant", "outline");
			expect(chip).toHaveClass("text-muted-foreground");
			expect(chip).not.toHaveClass("bg-orange-500");
		});

		it("is orange and filled once checked in today", () => {
			renderGroup();
			const chip = chipOf("Read");
			expect(chip).toHaveAttribute("data-state", "checked-in");
			expect(chip).toHaveClass("bg-orange-500");
			expect(chip).not.toHaveClass("text-muted-foreground");
		});
	});

	describe("ticking", () => {
		function stubFetch(ok = true) {
			const fetchMock = vi.fn().mockResolvedValue({
				ok,
				json: async () => ({}),
			});
			vi.stubGlobal("fetch", fetchMock);
			return fetchMock;
		}

		it("POSTs today's local date, and shows the Streak plus one, ticked and orange", async () => {
			const fetchMock = stubFetch();
			const { user } = renderGroup();

			await user.click(checkbox("Meditate"));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(fetchMock.mock.calls[0][0]).toBe("/api/habits/check-ins");
			expect(fetchMock.mock.calls[0][1].method).toBe("POST");
			expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
				habitId: "h1",
				date: "2026-12-21",
				today: "2026-12-21",
			});
			expect(chipOf("Meditate")).toHaveTextContent("🔥 13");
			expect(chipOf("Meditate")).toHaveAttribute("data-state", "checked-in");
			expect(checkbox("Meditate")).toBeChecked();
		});

		it("unticking sends DELETE for the same date and goes back to pending", async () => {
			const fetchMock = stubFetch();
			const { user } = renderGroup();

			await user.click(checkbox("Meditate"));
			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			await waitFor(() => expect(checkbox("Meditate")).toBeEnabled());
			await user.click(checkbox("Meditate"));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
			expect(fetchMock.mock.calls[1][0]).toBe(
				"/api/habits/check-ins?habitId=h1&date=2026-12-21&today=2026-12-21",
			);
			expect(fetchMock.mock.calls[1][1].method).toBe("DELETE");
			expect(chipOf("Meditate")).toHaveTextContent("🔥 12");
			expect(chipOf("Meditate")).toHaveAttribute("data-state", "pending");
			expect(checkbox("Meditate")).not.toBeChecked();
		});

		it("undoes a Habit that is already checked in today with DELETE", async () => {
			const fetchMock = stubFetch();
			const { user } = renderGroup();

			await user.click(checkbox("Read"));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
			expect(fetchMock.mock.calls[0][0]).toContain(
				"habitId=h2&date=2026-12-21&today=2026-12-21",
			);
			expect(chipOf("Read")).toHaveTextContent("🔥 2");
		});

		it("uses the device's date at the moment of the tick (local midnight is the cutoff)", async () => {
			const fetchMock = stubFetch();
			const { user } = renderGroup();

			vi.setSystemTime(new Date(2026, 11, 21, 23, 59, 59));
			await user.click(checkbox("Meditate"));
			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			const body = JSON.parse(fetchMock.mock.calls[0][1].body);
			expect(body.date).toBe("2026-12-21");
			expect(body.today).toBe("2026-12-21");
		});

		it("never touches another Habit", async () => {
			const fetchMock = stubFetch();
			const { user } = renderGroup();
			await user.click(checkbox("Meditate"));
			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(chipOf("Read")).toHaveTextContent("🔥 3");
			expect(checkbox("Read")).toBeChecked();
		});

		it("keeps a checked-in row in place, ticked, with its title struck through", async () => {
			stubFetch();
			const { user } = renderGroup();
			expect(
				within(row("Meditate")).getByTestId("habit-title"),
			).not.toHaveClass("line-through");

			await user.click(checkbox("Meditate"));

			// Same slot as before: still first, and Read still second.
			expect(
				rows().map((r) => within(r).getByTestId("habit-title").textContent),
			).toEqual(["Meditate", "Read"]);
			expect(checkbox("Meditate")).toBeChecked();
			expect(within(row("Meditate")).getByTestId("habit-title")).toHaveClass(
				"line-through",
			);
			// A Habit already checked in at load is struck through as well.
			expect(within(row("Read")).getByTestId("habit-title")).toHaveClass(
				"line-through",
			);
		});

		it("counts the Check-in in the header at once, and takes it off again when unticked", async () => {
			stubFetch();
			const { user } = renderGroup();
			expect(header()).toHaveTextContent("Habits 1/2");

			await user.click(checkbox("Meditate"));
			expect(header()).toHaveTextContent("Habits 2/2");
			await waitFor(() => expect(checkbox("Meditate")).toBeEnabled());

			await user.click(checkbox("Meditate"));
			expect(header()).toHaveTextContent("Habits 1/2");
		});

		it("fresh server data replaces the optimistic state, per Habit", async () => {
			stubFetch();
			const { user, rerender } = renderGroup();
			await user.click(checkbox("Meditate"));
			await user.click(checkbox("Read"));
			await waitFor(() => expect(checkbox("Read")).toBeEnabled());
			expect(chipOf("Meditate")).toHaveTextContent("🔥 13");
			expect(chipOf("Read")).toHaveTextContent("🔥 2");

			// A refetch lands: Meditate has a new server object, Read the same one.
			rerender(
				<HabitsGroup
					habits={habits}
					goals={goals}
					streaks={{
						...streaks,
						h1: createHabitStreak({ streak: 20, checkedInToday: true }),
					}}
				/>,
			);

			expect(chipOf("Meditate")).toHaveTextContent("🔥 20");
			expect(chipOf("Meditate")).toHaveAttribute("data-state", "checked-in");
			// Read's server data did not change, so its optimistic state stands.
			expect(chipOf("Read")).toHaveTextContent("🔥 2");
		});

		it("rolls the row and the header back, with the error toast, when the request fails", async () => {
			const fetchMock = stubFetch(false);
			const errorToast = vi.spyOn(toast, "error").mockReturnValue("");
			vi.spyOn(console, "error").mockImplementation(() => {});
			const { user } = renderGroup();

			await user.click(checkbox("Meditate"));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			await waitFor(() => expect(checkbox("Meditate")).toBeEnabled());
			expect(errorToast).toHaveBeenCalledWith("Failed to save Check-in");
			expect(checkbox("Meditate")).not.toBeChecked();
			expect(chipOf("Meditate")).toHaveTextContent("🔥 12");
			expect(chipOf("Meditate")).toHaveAttribute("data-state", "pending");
			expect(header()).toHaveTextContent("Habits 1/2");
		});

		it("rolls an undo back, with the undo toast, when the request fails", async () => {
			stubFetch(false);
			const errorToast = vi.spyOn(toast, "error").mockReturnValue("");
			vi.spyOn(console, "error").mockImplementation(() => {});
			const { user } = renderGroup();

			await user.click(checkbox("Read"));

			await waitFor(() =>
				expect(errorToast).toHaveBeenCalledWith("Failed to undo Check-in"),
			);
			await waitFor(() => expect(checkbox("Read")).toBeEnabled());
			expect(checkbox("Read")).toBeChecked();
			expect(chipOf("Read")).toHaveTextContent("🔥 3");
			expect(header()).toHaveTextContent("Habits 1/2");
		});
	});

	describe("clicking a row", () => {
		it("opens the Edit Habit dialog for that Habit, pre-filled", async () => {
			const { user } = renderGroup();

			await user.click(within(row("Read")).getByTestId("habit-title"));

			const dialog = await screen.findByRole("dialog");
			expect(within(dialog).getByText("Edit Habit")).toBeInTheDocument();
			expect(within(dialog).getByLabelText("Title")).toHaveValue("Read");
			expect(within(dialog).getByLabelText("Description")).toHaveValue(
				"Twenty pages of anything that is not a screen",
			);
		});

		it("opens it from the chip and the description too, anywhere but the checkbox", async () => {
			const { user } = renderGroup();

			await user.click(chipOf("Meditate"));

			const dialog = await screen.findByRole("dialog");
			expect(within(dialog).getByLabelText("Title")).toHaveValue("Meditate");
		});

		it("does not open it when the checkbox is clicked", async () => {
			const fetchMock = vi.fn().mockResolvedValue({ ok: true });
			vi.stubGlobal("fetch", fetchMock);
			const { user } = renderGroup();

			await user.click(checkbox("Meditate"));
			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

			expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		});
	});
});

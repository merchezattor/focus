import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHabit, createHabitStreak } from "@/test/fixtures";
import { render, screen, waitFor } from "@/test/test-utils";
import { HabitChips } from "../HabitChips";

const habits = [
	createHabit({ id: "h1", title: "Meditate", emoji: "🧘", orderNum: 0 }),
	createHabit({ id: "h2", title: "Read", emoji: "📚", orderNum: 1 }),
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

describe("HabitChips", () => {
	beforeEach(() => {
		vi.unstubAllGlobals();
		// 09:00 local time on the 21st: the device clock decides the local date.
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 11, 21, 9, 0, 0));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("shows one chip per Working Habit, in the given order, as `emoji title · streak`", () => {
		render(<HabitChips habits={habits} streaks={streaks} />);
		const chips = screen.getAllByRole("button");
		expect(chips.map((c) => c.textContent)).toEqual([
			"🧘 Meditate · 12",
			"📚 Read · 3",
		]);
	});

	it("keeps the stored order, not alphabetical", () => {
		render(
			<HabitChips
				habits={[
					createHabit({ id: "z", title: "Zen", emoji: "🧘" }),
					createHabit({ id: "a", title: "Art", emoji: "🎨" }),
				]}
				streaks={{ z: createHabitStreak(), a: createHabitStreak() }}
			/>,
		);
		expect(screen.getAllByRole("button").map((c) => c.textContent)).toEqual([
			"🧘 Zen · 0",
			"🎨 Art · 0",
		]);
	});

	it("hides Frozen and Archived Habits", () => {
		render(<HabitChips habits={habits} streaks={streaks} />);
		expect(screen.queryByText(/Stretch/)).not.toBeInTheDocument();
		expect(screen.queryByText(/Run/)).not.toBeInTheDocument();
	});

	it("renders nothing when there are no Working Habits", () => {
		render(<HabitChips habits={[habits[2], habits[3]]} streaks={streaks} />);
		expect(screen.queryByTestId("habit-chips")).not.toBeInTheDocument();
	});

	it("shows 0 for a Habit with no streak data yet", () => {
		render(<HabitChips habits={[habits[0]]} streaks={{}} />);
		expect(screen.getByRole("button")).toHaveTextContent("🧘 Meditate · 0");
	});

	it("a chip without today's Check-in is pending, not broken", () => {
		render(<HabitChips habits={habits} streaks={streaks} />);
		const pending = screen.getByRole("button", { name: /Meditate/ });
		expect(pending).toHaveAttribute("aria-pressed", "false");
		expect(pending).toHaveAttribute("data-state", "pending");
		// A quiet outline, never the destructive variant.
		expect(pending).toHaveAttribute("data-variant", "outline");

		const done = screen.getByRole("button", { name: /Read/ });
		expect(done).toHaveAttribute("aria-pressed", "true");
		expect(done).toHaveAttribute("data-state", "checked-in");
	});

	describe("tapping", () => {
		function stubFetch(ok = true) {
			const fetchMock = vi.fn().mockResolvedValue({
				ok,
				json: async () => ({}),
			});
			vi.stubGlobal("fetch", fetchMock);
			return fetchMock;
		}

		it("a pending chip POSTs today's local date and shows the Streak plus one as checked in", async () => {
			const fetchMock = stubFetch();
			const { user } = render(<HabitChips habits={habits} streaks={streaks} />);

			await user.click(screen.getByRole("button", { name: /Meditate/ }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(fetchMock.mock.calls[0][0]).toBe("/api/habits/check-ins");
			expect(fetchMock.mock.calls[0][1].method).toBe("POST");
			expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
				habitId: "h1",
				date: "2026-12-21",
				today: "2026-12-21",
			});
			const chip = screen.getByRole("button", { name: /Meditate/ });
			expect(chip).toHaveTextContent("🧘 Meditate · 13");
			expect(chip).toHaveAttribute("aria-pressed", "true");
		});

		it("tapping again sends DELETE for the same date and goes back to pending", async () => {
			const fetchMock = stubFetch();
			const { user } = render(<HabitChips habits={habits} streaks={streaks} />);

			await user.click(screen.getByRole("button", { name: /Meditate/ }));
			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			await waitFor(() =>
				expect(screen.getByRole("button", { name: /Meditate/ })).toBeEnabled(),
			);
			await user.click(screen.getByRole("button", { name: /Meditate/ }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
			expect(fetchMock.mock.calls[1][0]).toBe(
				"/api/habits/check-ins?habitId=h1&date=2026-12-21&today=2026-12-21",
			);
			expect(fetchMock.mock.calls[1][1].method).toBe("DELETE");
			const chip = screen.getByRole("button", { name: /Meditate/ });
			expect(chip).toHaveTextContent("🧘 Meditate · 12");
			expect(chip).toHaveAttribute("data-state", "pending");
		});

		it("a chip already checked in today undoes it with DELETE", async () => {
			const fetchMock = stubFetch();
			const { user } = render(<HabitChips habits={habits} streaks={streaks} />);

			await user.click(screen.getByRole("button", { name: /Read/ }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
			expect(fetchMock.mock.calls[0][0]).toContain(
				"habitId=h2&date=2026-12-21&today=2026-12-21",
			);
			expect(screen.getByRole("button", { name: /Read/ })).toHaveTextContent(
				"📚 Read · 2",
			);
		});

		it("uses the device's date at the moment of the tap (local midnight is the cutoff)", async () => {
			const fetchMock = stubFetch();
			const { user } = render(<HabitChips habits={habits} streaks={streaks} />);

			vi.setSystemTime(new Date(2026, 11, 21, 23, 59, 59));
			await user.click(screen.getByRole("button", { name: /Meditate/ }));
			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			const body = JSON.parse(fetchMock.mock.calls[0][1].body);
			expect(body.date).toBe("2026-12-21");
			expect(body.today).toBe("2026-12-21");
		});

		it("never touches another Habit", async () => {
			const fetchMock = stubFetch();
			const { user } = render(<HabitChips habits={habits} streaks={streaks} />);
			await user.click(screen.getByRole("button", { name: /Meditate/ }));
			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(screen.getByRole("button", { name: /Read/ })).toHaveTextContent(
				"📚 Read · 3",
			);
		});

		it("fresh server data replaces the optimistic state, per Habit", async () => {
			stubFetch();
			const { user, rerender } = render(
				<HabitChips habits={habits} streaks={streaks} />,
			);
			await user.click(screen.getByRole("button", { name: /Meditate/ }));
			await user.click(screen.getByRole("button", { name: /Read/ }));
			await waitFor(() =>
				expect(screen.getByRole("button", { name: /Read/ })).toBeEnabled(),
			);
			expect(
				screen.getByRole("button", { name: /Meditate/ }),
			).toHaveTextContent("· 13");
			expect(screen.getByRole("button", { name: /Read/ })).toHaveTextContent(
				"· 2",
			);

			// A refetch lands: Meditate has a new server object, Read the same one.
			rerender(
				<HabitChips
					habits={habits}
					streaks={{
						...streaks,
						h1: createHabitStreak({ streak: 20, checkedInToday: true }),
					}}
				/>,
			);

			const meditate = screen.getByRole("button", { name: /Meditate/ });
			expect(meditate).toHaveTextContent("🧘 Meditate · 20");
			expect(meditate).toHaveAttribute("data-state", "checked-in");
			// Read's server data did not change, so its optimistic state stands.
			expect(screen.getByRole("button", { name: /Read/ })).toHaveTextContent(
				"📚 Read · 2",
			);
		});

		it("reverts and stays pending when the request fails", async () => {
			const fetchMock = stubFetch(false);
			const { user } = render(<HabitChips habits={habits} streaks={streaks} />);

			await user.click(screen.getByRole("button", { name: /Meditate/ }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			await waitFor(() =>
				expect(screen.getByRole("button", { name: /Meditate/ })).toBeEnabled(),
			);
			const chip = screen.getByRole("button", { name: /Meditate/ });
			expect(chip).toHaveTextContent("🧘 Meditate · 12");
			expect(chip).toHaveAttribute("data-state", "pending");
		});
	});
});

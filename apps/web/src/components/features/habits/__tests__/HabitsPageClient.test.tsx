import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { createGoal, createHabit, createHabitStreak } from "@/test/fixtures";
import { render, screen, waitFor, within } from "@/test/test-utils";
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
		<SidebarProvider>
			<HabitsPageClient
				habits={habits}
				goals={goals}
				streaks={streaks}
				{...props}
			/>
		</SidebarProvider>,
	);
}

describe("HabitsPageClient", () => {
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

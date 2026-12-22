import { beforeEach, describe, expect, it, vi } from "vitest";
import { createGoal, createHabit } from "@/test/fixtures";
import { render, screen, waitFor } from "@/test/test-utils";
import { HabitDialog } from "../HabitDialog";

const goals = [
	createGoal({ id: "goal-1", name: "Be healthy" }),
	createGoal({ id: "goal-2", name: "Learn more" }),
];

function stubFetch() {
	const fetchMock = vi.fn().mockResolvedValue({
		ok: true,
		json: async () => ({ habit: { id: "h1" } }),
	});
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

const lastBody = (fetchMock: ReturnType<typeof vi.fn>) =>
	JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));

describe("HabitDialog", () => {
	beforeEach(() => {
		vi.unstubAllGlobals();
		HTMLElement.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
		HTMLElement.prototype.setPointerCapture = vi.fn();
		HTMLElement.prototype.releasePointerCapture = vi.fn();
		HTMLElement.prototype.scrollIntoView = vi.fn();
	});

	describe("create", () => {
		it("requires a title and an emoji: Create is disabled until both are set", async () => {
			const fetchMock = stubFetch();
			const { user } = render(
				<HabitDialog open={true} onOpenChange={vi.fn()} goals={goals} />,
			);
			const create = screen.getByRole("button", { name: "Create Habit" });
			expect(create).toBeDisabled();

			await user.type(screen.getByPlaceholderText("Habit title"), "Meditate");
			expect(create).toBeDisabled(); // emoji still missing

			await user.click(screen.getByRole("button", { name: "Meditation" }));
			expect(create).toBeEnabled();

			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("is disabled with an emoji but no title", async () => {
			const { user } = render(
				<HabitDialog open={true} onOpenChange={vi.fn()} goals={goals} />,
			);
			await user.click(screen.getByRole("button", { name: "Meditation" }));
			expect(
				screen.getByRole("button", { name: "Create Habit" }),
			).toBeDisabled();
		});

		it("does not send a request when the title is only spaces", async () => {
			const fetchMock = stubFetch();
			const { user } = render(
				<HabitDialog open={true} onOpenChange={vi.fn()} goals={goals} />,
			);
			await user.type(screen.getByPlaceholderText("Habit title"), "   ");
			await user.click(screen.getByRole("button", { name: "Meditation" }));
			expect(
				screen.getByRole("button", { name: "Create Habit" }),
			).toBeDisabled();
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("posts title, emoji, description and Goal", async () => {
			const fetchMock = stubFetch();
			const onOpenChange = vi.fn();
			const { user } = render(
				<HabitDialog open={true} onOpenChange={onOpenChange} goals={goals} />,
			);
			await user.type(screen.getByPlaceholderText("Habit title"), "Meditate");
			await user.type(
				screen.getByPlaceholderText("Description (optional)"),
				"10 minutes",
			);
			await user.click(screen.getByRole("button", { name: "Meditation" }));
			await user.click(screen.getByRole("combobox", { name: /goal/i }));
			await user.click(screen.getByRole("option", { name: "Be healthy" }));
			await user.click(screen.getByRole("button", { name: "Create Habit" }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(fetchMock.mock.calls[0][0]).toBe("/api/habits");
			expect(fetchMock.mock.calls[0][1].method).toBe("POST");
			expect(lastBody(fetchMock)).toEqual({
				title: "Meditate",
				emoji: "🧘",
				description: "10 minutes",
				goalId: "goal-1",
			});
			await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
		});

		it("creates a Habit with the Japan flag", async () => {
			const fetchMock = stubFetch();
			const { user } = render(
				<HabitDialog open={true} onOpenChange={vi.fn()} goals={goals} />,
			);
			await user.type(screen.getByPlaceholderText("Habit title"), "Japanese");
			await user.click(screen.getByRole("button", { name: "Japan flag" }));
			await user.click(screen.getByRole("button", { name: "Create Habit" }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(lastBody(fetchMock)).toEqual({ title: "Japanese", emoji: "🇯🇵" });
		});

		it("scrolls the emoji inside a bounded height", () => {
			render(<HabitDialog open={true} onOpenChange={vi.fn()} goals={goals} />);
			const picker = screen.getByTestId("emoji-picker");
			expect(picker).toHaveClass("overflow-y-auto");
			expect(picker.className).toMatch(/(^|\s)max-h-\S+/);
		});

		it("keeps Cancel and Create outside the scrolling fields, in a dialog no taller than the screen", () => {
			render(<HabitDialog open={true} onOpenChange={vi.fn()} goals={goals} />);
			const actions = screen.getByTestId("habit-dialog-actions");
			expect(actions).toContainElement(
				screen.getByRole("button", { name: "Cancel" }),
			);
			expect(actions).toContainElement(
				screen.getByRole("button", { name: "Create Habit" }),
			);

			const fields = screen.getByTestId("habit-dialog-fields");
			expect(fields).toHaveClass("overflow-y-auto");
			expect(fields).toContainElement(screen.getByTestId("emoji-picker"));
			expect(fields).not.toContainElement(actions);

			expect(screen.getByRole("dialog")).toHaveClass(
				"max-h-[calc(100dvh-2rem)]",
			);
		});

		it("has no status field: a new Habit starts Working", () => {
			render(<HabitDialog open={true} onOpenChange={vi.fn()} goals={goals} />);
			expect(
				screen.queryByRole("combobox", { name: /status/i }),
			).not.toBeInTheDocument();
		});
	});

	describe("edit", () => {
		const habit = createHabit({
			id: "habit-1",
			title: "Meditate",
			emoji: "🧘",
			description: "10 minutes",
			goalId: "goal-1",
			status: "working",
		});

		it("pre-fills the fields", () => {
			render(
				<HabitDialog
					open={true}
					onOpenChange={vi.fn()}
					goals={goals}
					habitToEdit={habit}
				/>,
			);
			expect(
				screen.getByRole("heading", { name: "Edit Habit" }),
			).toBeInTheDocument();
			expect(screen.getByDisplayValue("Meditate")).toBeInTheDocument();
			expect(screen.getByDisplayValue("10 minutes")).toBeInTheDocument();
			expect(
				screen.getByRole("button", { name: "Meditation" }),
			).toHaveAttribute("aria-pressed", "true");
			expect(screen.getByRole("combobox", { name: /goal/i })).toHaveTextContent(
				"Be healthy",
			);
			expect(
				screen.getByRole("combobox", { name: /status/i }),
			).toHaveTextContent("Working");
		});

		it("edits title, description and emoji", async () => {
			const fetchMock = stubFetch();
			const { user } = render(
				<HabitDialog
					open={true}
					onOpenChange={vi.fn()}
					goals={goals}
					habitToEdit={habit}
				/>,
			);
			const title = screen.getByDisplayValue("Meditate");
			await user.clear(title);
			await user.type(title, "Read");
			await user.clear(screen.getByDisplayValue("10 minutes"));
			await user.click(screen.getByRole("button", { name: "Books" }));
			await user.click(screen.getByRole("button", { name: "Save" }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(fetchMock.mock.calls[0][1].method).toBe("PUT");
			expect(lastBody(fetchMock)).toEqual({
				id: "habit-1",
				title: "Read",
				emoji: "📚",
				description: null,
			});
		});

		describe("a Habit whose emoji is not in the list", () => {
			const unlisted = { ...habit, emoji: "🦄" };

			it("shows that emoji as the selected Current tile", () => {
				render(
					<HabitDialog
						open={true}
						onOpenChange={vi.fn()}
						goals={goals}
						habitToEdit={unlisted}
					/>,
				);
				const tile = screen.getByRole("button", { name: "Current emoji 🦄" });
				expect(tile).toHaveAttribute("aria-pressed", "true");
				const pressed = screen
					.getAllByRole("button")
					.filter((b) => b.getAttribute("aria-pressed") === "true");
				expect(pressed).toEqual([tile]);
			});

			it("keeps that emoji when saved without picking another", async () => {
				const fetchMock = stubFetch();
				const { user } = render(
					<HabitDialog
						open={true}
						onOpenChange={vi.fn()}
						goals={goals}
						habitToEdit={unlisted}
					/>,
				);
				await user.type(screen.getByDisplayValue("Meditate"), "!");
				await user.click(screen.getByRole("button", { name: "Save" }));

				await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
				expect(lastBody(fetchMock)).toEqual({
					id: "habit-1",
					title: "Meditate!",
				});
			});

			it("keeps the Current tile after another emoji is picked, so it can be picked back", async () => {
				const fetchMock = stubFetch();
				const onOpenChange = vi.fn();
				const { user } = render(
					<HabitDialog
						open={true}
						onOpenChange={onOpenChange}
						goals={goals}
						habitToEdit={unlisted}
					/>,
				);
				await user.click(screen.getByRole("button", { name: "Books" }));
				const tile = screen.getByRole("button", { name: "Current emoji 🦄" });
				expect(tile).toHaveAttribute("aria-pressed", "false");

				await user.click(tile);
				expect(tile).toHaveAttribute("aria-pressed", "true");
				await user.click(screen.getByRole("button", { name: "Save" }));
				// Back on the saved emoji, nothing changed, so nothing is sent.
				await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
				expect(fetchMock).not.toHaveBeenCalled();
			});
		});

		it("changes the Goal link", async () => {
			const fetchMock = stubFetch();
			const { user } = render(
				<HabitDialog
					open={true}
					onOpenChange={vi.fn()}
					goals={goals}
					habitToEdit={habit}
				/>,
			);
			await user.click(screen.getByRole("combobox", { name: /goal/i }));
			await user.click(screen.getByRole("option", { name: "Learn more" }));
			await user.click(screen.getByRole("button", { name: "Save" }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(lastBody(fetchMock)).toEqual({ id: "habit-1", goalId: "goal-2" });
		});

		it("clears the Goal link by sending goalId null", async () => {
			const fetchMock = stubFetch();
			const { user } = render(
				<HabitDialog
					open={true}
					onOpenChange={vi.fn()}
					goals={goals}
					habitToEdit={habit}
				/>,
			);
			await user.click(screen.getByRole("combobox", { name: /goal/i }));
			await user.click(screen.getByRole("option", { name: "No Goal" }));
			await user.click(screen.getByRole("button", { name: "Save" }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(lastBody(fetchMock)).toEqual({ id: "habit-1", goalId: null });
		});

		it("sets a Goal link on a Habit that had none", async () => {
			const fetchMock = stubFetch();
			const { user } = render(
				<HabitDialog
					open={true}
					onOpenChange={vi.fn()}
					goals={goals}
					habitToEdit={{ ...habit, goalId: null }}
				/>,
			);
			await user.click(screen.getByRole("combobox", { name: /goal/i }));
			await user.click(screen.getByRole("option", { name: "Be healthy" }));
			await user.click(screen.getByRole("button", { name: "Save" }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(lastBody(fetchMock)).toEqual({ id: "habit-1", goalId: "goal-1" });
		});

		it("sends the user's local date with a status change", async () => {
			vi.useFakeTimers({ toFake: ["Date"] });
			// 2026-12-20 10:00 on the device, whatever its timezone.
			vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0));
			try {
				const fetchMock = stubFetch();
				const { user } = render(
					<HabitDialog
						open={true}
						onOpenChange={vi.fn()}
						goals={goals}
						habitToEdit={habit}
					/>,
				);
				await user.click(screen.getByRole("combobox", { name: /status/i }));
				await user.click(screen.getByRole("option", { name: "Frozen" }));
				await user.click(screen.getByRole("button", { name: "Save" }));

				await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
				expect(lastBody(fetchMock)).toEqual({
					id: "habit-1",
					status: "frozen",
					localDate: "2026-12-20",
				});
			} finally {
				vi.useRealTimers();
			}
		});

		it("does not send a local date when the status is unchanged", async () => {
			const fetchMock = stubFetch();
			const { user } = render(
				<HabitDialog
					open={true}
					onOpenChange={vi.fn()}
					goals={goals}
					habitToEdit={habit}
				/>,
			);
			const title = screen.getByDisplayValue("Meditate");
			await user.type(title, "!");
			await user.click(screen.getByRole("button", { name: "Save" }));

			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			expect(lastBody(fetchMock)).toEqual({
				id: "habit-1",
				title: "Meditate!",
			});
		});

		it("blocks saving when the title is cleared", async () => {
			const fetchMock = stubFetch();
			const { user } = render(
				<HabitDialog
					open={true}
					onOpenChange={vi.fn()}
					goals={goals}
					habitToEdit={habit}
				/>,
			);
			await user.clear(screen.getByDisplayValue("Meditate"));
			expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
			expect(fetchMock).not.toHaveBeenCalled();
		});
	});
});

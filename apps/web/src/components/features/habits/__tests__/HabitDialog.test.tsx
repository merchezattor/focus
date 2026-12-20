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

			await user.click(screen.getByRole("button", { name: "🧘" }));
			expect(create).toBeEnabled();

			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("is disabled with an emoji but no title", async () => {
			const { user } = render(
				<HabitDialog open={true} onOpenChange={vi.fn()} goals={goals} />,
			);
			await user.click(screen.getByRole("button", { name: "🧘" }));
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
			await user.click(screen.getByRole("button", { name: "🧘" }));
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
			await user.click(screen.getByRole("button", { name: "🧘" }));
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
			expect(screen.getByRole("button", { name: "🧘" })).toHaveAttribute(
				"aria-pressed",
				"true",
			);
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
			await user.click(screen.getByRole("button", { name: "📚" }));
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

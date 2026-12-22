import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@/test/test-utils";
import { EmojiPicker } from "../EmojiPicker";
import { HABIT_EMOJI_THEMES, HABIT_EMOJIS } from "../habit-emojis";

const total = HABIT_EMOJIS.length;

describe("EmojiPicker", () => {
	it("shows each theme as a header above its emoji, in order", () => {
		render(<EmojiPicker value="" onChange={vi.fn()} />);
		const picker = screen.getByTestId("emoji-picker");
		const headings = within(picker).getAllByRole("heading", { level: 3 });
		expect(headings.map((h) => h.textContent)).toEqual(
			HABIT_EMOJI_THEMES.map((t) => t.title),
		);
		HABIT_EMOJI_THEMES.forEach((theme, i) => {
			const group = within(picker).getByRole("group", { name: theme.title });
			expect(group).toContainElement(headings[i]);
			expect(within(group).getAllByRole("button")).toHaveLength(
				theme.emojis.length,
			);
		});
		expect(within(picker).getAllByRole("button")).toHaveLength(total);
	});

	it("names every emoji button by what it is, not by the bare glyph", () => {
		render(<EmojiPicker value="" onChange={vi.fn()} />);
		for (const { emoji, name } of HABIT_EMOJIS) {
			const button = screen.getByRole("button", { name });
			expect(button).toHaveAccessibleName(name);
			expect(button).toHaveTextContent(emoji);
		}
		expect(
			screen.getByRole("button", { name: "Japan flag" }),
		).toBeInTheDocument();
	});

	it("offers the sugar and alcohol emoji as no-sugar and no-alcohol choices", () => {
		render(<EmojiPicker value="" onChange={vi.fn()} />);
		expect(screen.getByRole("button", { name: "No sugar" })).toHaveTextContent(
			"🍬",
		);
		expect(
			screen.getByRole("button", { name: "No alcohol" }),
		).toHaveTextContent("🍺");
		expect(
			screen.queryByRole("button", { name: "Sugar" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Alcohol" }),
		).not.toBeInTheDocument();
	});

	it("marks only the selected emoji as pressed and highlighted", () => {
		render(<EmojiPicker value="🧘" onChange={vi.fn()} />);
		const pressed = screen
			.getAllByRole("button")
			.filter((b) => b.getAttribute("aria-pressed") === "true");
		expect(pressed).toHaveLength(1);
		expect(pressed[0]).toHaveAccessibleName("Meditation");
		expect(pressed[0]).toHaveClass("border-primary");
		expect(screen.getByRole("button", { name: "Books" })).toHaveClass(
			"border-transparent",
		);
	});

	it("reports the emoji that was clicked", async () => {
		const onChange = vi.fn();
		const { user } = render(<EmojiPicker value="" onChange={onChange} />);
		await user.click(screen.getByRole("button", { name: "Japan flag" }));
		expect(onChange).toHaveBeenCalledWith("🇯🇵");
	});

	it("shows no Current tile when the saved emoji is in the list", () => {
		render(<EmojiPicker value="🧘" currentEmoji="🧘" onChange={vi.fn()} />);
		expect(screen.queryByText("Current")).not.toBeInTheDocument();
		expect(screen.getAllByRole("button")).toHaveLength(total);
	});

	it("shows a saved emoji that is not in the list as a first Current tile", () => {
		render(<EmojiPicker value="🦄" currentEmoji="🦄" onChange={vi.fn()} />);
		const groups = screen.getAllByRole("group");
		const current = screen.getByRole("group", { name: "Current" });
		expect(groups[0]).toBe(screen.getByTestId("emoji-picker"));
		expect(groups[1]).toBe(current);
		const tile = within(current).getByRole("button", {
			name: "Current emoji 🦄",
		});
		expect(tile).toHaveAttribute("aria-pressed", "true");
		expect(screen.getAllByRole("button")).toHaveLength(total + 1);
	});
});

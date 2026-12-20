import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@/test/test-utils";
import { ActionItem } from "../ActionItem";

// The real Link needs a TanStack router; a plain anchor is enough to check hrefs.
vi.mock("next/link", () => ({
	default: ({
		href,
		children,
		...rest
	}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
		<a href={href} {...rest}>
			{children}
		</a>
	),
}));

const base = {
	id: "a1",
	entityId: "habit-1",
	entityType: "habit" as const,
	actorId: "user-1",
	actorType: "user" as const,
	changes: null,
	metadata: { title: "Meditate" },
	createdAt: new Date("2026-12-20T10:00:00Z"),
	isRead: true,
};

describe("ActionItem for habits", () => {
	it("lists a habit create as 'Created Habit \"title\"' linked to the Habits page", () => {
		render(<ActionItem action={{ ...base, actionType: "create" }} />);
		expect(screen.getByText(/Created/)).toBeInTheDocument();
		const link = screen.getByRole("link", { name: 'Habit "Meditate"' });
		expect(link).toHaveAttribute("href", "/habits");
	});

	it("lists a habit update", () => {
		render(
			<ActionItem
				action={{
					...base,
					actionType: "update",
					changes: { status: "frozen" },
				}}
			/>,
		);
		expect(screen.getByText(/Updated/)).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: 'Habit "Meditate"' }),
		).toHaveAttribute("href", "/habits");
	});

	it("lists a habit delete without a link", () => {
		render(<ActionItem action={{ ...base, actionType: "delete" }} />);
		expect(screen.getByText('Deleted Habit "Meditate"')).toBeInTheDocument();
		expect(screen.queryByRole("link")).not.toBeInTheDocument();
	});
});

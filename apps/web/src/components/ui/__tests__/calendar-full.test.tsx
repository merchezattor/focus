import { vi } from "vitest";

// The month atom reads the device clock when the module loads, so the clock
// is set before the imports below run.
vi.hoisted(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2026, 11, 21, 9, 0, 0));
});

import { describe, expect, it } from "vitest";
import { render, screen, within } from "@/test/test-utils";
import { CalendarBody, CalendarProvider, type Feature } from "../calendar-full";

const feature = (id: string, name: string, day: number): Feature => ({
	id,
	name,
	startAt: new Date(2026, 11, day),
	endAt: new Date(2026, 11, day),
	status: { id: "p1", name: "p1", color: "#000" },
	kind: "task",
});

const features = [
	feature("t1", "Task one", 5),
	feature("t2", "Task two", 5),
	feature("t3", "Task three", 5),
	feature("t4", "Task four", 5),
	feature("m1", "Milestone", 9),
];

function renderCalendar(renderDay?: (date: Date) => React.ReactNode) {
	return render(
		<CalendarProvider startDay={1}>
			<CalendarBody features={features} renderDay={renderDay}>
				{({ feature }) => <span key={feature.id}>{feature.name}</span>}
			</CalendarBody>
		</CalendarProvider>,
	);
}

describe("CalendarBody", () => {
	it("renders a day's tasks and milestones the same with or without renderDay", () => {
		const plain = renderCalendar();
		const withoutSlot = plain.container.textContent;
		plain.unmount();

		const slotted = renderCalendar(() => null);
		expect(slotted.container.textContent).toBe(withoutSlot);
		expect(screen.getAllByText(/^Task /)).toHaveLength(3);
		expect(screen.getByText("+1 more")).toBeInTheDocument();
		expect(screen.getByText("Milestone")).toBeInTheDocument();
	});

	it("renders renderDay once for each day of the visible month, with that day's date", () => {
		const renderDay = vi.fn((date: Date) => (
			<span data-testid="slot">{date.getDate()}</span>
		));
		renderCalendar(renderDay);
		const slots = screen.getAllByTestId("slot");
		// December has 31 days; the days of the previous and next months around
		// the grid are out of bounds and get no slot.
		expect(slots).toHaveLength(31);
		expect(slots.map((s) => s.textContent)).toEqual(
			Array.from({ length: 31 }, (_, i) => String(i + 1)),
		);
		const dates = renderDay.mock.calls.map(([d]) => d);
		expect(
			dates.every((d) => d.getMonth() === 11 && d.getFullYear() === 2026),
		).toBe(true);
	});

	it("puts the slot in the cell of its own day, beside that day's items", () => {
		renderCalendar((date) => (
			<span data-testid={`slot-${date.getDate()}`}>slot</span>
		));
		const cell = screen.getByTestId("slot-5").closest("div.relative");
		expect(cell).not.toBeNull();
		expect(
			within(cell as HTMLElement).getByText("Task one"),
		).toBeInTheDocument();
		expect(
			within(cell as HTMLElement).queryByText("Milestone"),
		).not.toBeInTheDocument();
	});
});

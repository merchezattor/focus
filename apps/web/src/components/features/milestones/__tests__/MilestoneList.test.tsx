import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createGoal, createMilestone, createProject } from "@/test/fixtures";
import { render } from "@/test/test-utils";
import { MilestoneList } from "../MilestoneList";

const DAY = 24 * 60 * 60 * 1000;
const goals = [createGoal({ id: "goal-1", name: "Relocate" })];
const projects = [
	createProject({ id: "n3", name: "Japanese N3" }),
	createProject({ id: "grp", name: "Japan Relocation", kind: "group" }),
];

const row = (title: string) =>
	screen.getByText(title).closest("div.group") as HTMLElement;

describe("MilestoneList links", () => {
	it("shows one chip per linked Goal or Project on Upcoming and Past rows", () => {
		render(
			<MilestoneList
				goals={goals}
				projects={projects}
				milestones={[
					createMilestone({
						title: "Moving to Japan",
						targetDate: new Date(Date.now() + 30 * DAY),
						goalIds: ["goal-1"],
						projectIds: ["n3", "grp"],
					}),
					createMilestone({
						title: "First trip",
						targetDate: new Date(Date.now() - 30 * DAY),
						projectIds: ["n3"],
					}),
				]}
			/>,
		);

		const upcoming = within(row("Moving to Japan"));
		expect(upcoming.getByText("Relocate")).toBeInTheDocument();
		expect(upcoming.getByText("Japanese N3")).toBeInTheDocument();
		expect(upcoming.getByText("Japan Relocation")).toBeInTheDocument();
		expect(upcoming.getAllByTestId("milestone-link")).toHaveLength(3);

		const past = within(row("First trip"));
		expect(past.getByText("Japanese N3")).toBeInTheDocument();
		expect(past.getAllByTestId("milestone-link")).toHaveLength(1);
	});

	it("shows no chips on a Milestone with no links", () => {
		render(
			<MilestoneList
				goals={goals}
				projects={projects}
				milestones={[
					createMilestone({
						title: "Promotion",
						targetDate: new Date(Date.now() + 30 * DAY),
					}),
				]}
			/>,
		);

		expect(screen.queryByTestId("milestone-link")).not.toBeInTheDocument();
	});

	it("shows the same Goal on every Milestone linked to it", () => {
		render(
			<MilestoneList
				goals={goals}
				projects={projects}
				milestones={[
					createMilestone({
						title: "Visa",
						targetDate: new Date(Date.now() + 10 * DAY),
						goalIds: ["goal-1"],
					}),
					createMilestone({
						title: "Move",
						targetDate: new Date(Date.now() + 40 * DAY),
						goalIds: ["goal-1"],
					}),
				]}
			/>,
		);

		expect(within(row("Visa")).getByText("Relocate")).toBeInTheDocument();
		expect(within(row("Move")).getByText("Relocate")).toBeInTheDocument();
	});

	it("shows no chip for a link whose Goal or Project the user no longer has", () => {
		render(
			<MilestoneList
				goals={goals}
				projects={projects}
				milestones={[
					createMilestone({
						title: "Visa",
						targetDate: new Date(Date.now() + 10 * DAY),
						goalIds: ["deleted-goal"],
					}),
				]}
			/>,
		);

		expect(screen.queryByTestId("milestone-link")).not.toBeInTheDocument();
	});
});

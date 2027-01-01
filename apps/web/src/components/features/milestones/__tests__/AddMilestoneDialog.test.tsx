vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGoal, createMilestone, createProject } from "@/test/fixtures";
import { render } from "@/test/test-utils";
import { AddMilestoneDialog } from "../AddMilestoneDialog";

const goals = [createGoal({ id: "goal-1", name: "Relocate" })];
const projects = [
	createProject({ id: "n3", name: "Japanese N3", status: "working" }),
	createProject({ id: "grp", name: "Japan Relocation", kind: "group" }),
	createProject({ id: "old", name: "Old plan", status: "archived" }),
];

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
	fetchMock = vi.fn().mockResolvedValue({
		ok: true,
		json: async () => ({}),
	});
	vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

function body() {
	return JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
}

const linkedTo = () => screen.getByRole("combobox", { name: /linked to/i });

describe("AddMilestoneDialog links", () => {
	it("offers Goals, Groups and Projects of every status in search, without No Parent", async () => {
		const { user } = render(
			<AddMilestoneDialog
				open
				onOpenChange={vi.fn()}
				goals={goals}
				projects={projects}
			/>,
		);

		await user.click(linkedTo());

		for (const name of [
			/relocate/i,
			/japan relocation/i,
			/japanese n3/i,
			/old plan/i,
		]) {
			expect(screen.getByRole("option", { name })).toBeInTheDocument();
		}
		expect(
			screen.queryByRole("option", { name: /no parent/i }),
		).not.toBeInTheDocument();

		await user.type(screen.getByPlaceholderText(/search goals/i), "japan r");
		expect(
			screen.getByRole("option", { name: /japan relocation/i }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("option", { name: /japanese n3/i }),
		).not.toBeInTheDocument();
	});

	async function fillAndSubmit(
		user: ReturnType<typeof render>["user"],
		button: RegExp,
	) {
		await user.click(screen.getByRole("button", { name: button }));
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
	}

	async function pickDate(user: ReturnType<typeof render>["user"]) {
		await user.click(screen.getByRole("button", { name: /pick a date/i }));
		const grid = await screen.findByRole("grid");
		await user.click(
			within(grid)
				.getAllByRole("gridcell")[10]
				.querySelector("button") as HTMLElement,
		);
	}

	it("creates a Milestone with no links when nothing is picked", async () => {
		const { user } = render(
			<AddMilestoneDialog
				open
				onOpenChange={vi.fn()}
				goals={goals}
				projects={projects}
			/>,
		);
		await user.type(screen.getByLabelText("Title"), "Promotion");
		await pickDate(user);
		await fillAndSubmit(user, /create milestone/i);

		expect(fetchMock.mock.calls[0][1].method).toBe("POST");
		expect(body()).toMatchObject({
			title: "Promotion",
			goalIds: [],
			projectIds: [],
		});
	});

	it("creates a Milestone linked to a Goal, a Project and a Group", async () => {
		const { user } = render(
			<AddMilestoneDialog
				open
				onOpenChange={vi.fn()}
				goals={goals}
				projects={projects}
			/>,
		);
		await user.type(screen.getByLabelText("Title"), "Moving to Japan");
		await pickDate(user);
		await user.click(linkedTo());
		await user.click(screen.getByRole("option", { name: /relocate/i }));
		// The list stays open after a pick, so several can be chosen in a row.
		await user.click(screen.getByRole("option", { name: /japanese n3/i }));
		await user.click(screen.getByRole("option", { name: /japan relocation/i }));
		await user.keyboard("{Escape}");
		await fillAndSubmit(user, /create milestone/i);

		expect(body()).toMatchObject({
			title: "Moving to Japan",
			goalIds: ["goal-1"],
			projectIds: ["n3", "grp"],
		});
	});

	const saved = createMilestone({
		id: "550e8400-e29b-41d4-a716-446655440000",
		title: "Moving to Japan",
		goalIds: ["goal-1"],
		projectIds: ["n3"],
	});

	it("shows the saved links when Edit Milestone opens", () => {
		render(
			<AddMilestoneDialog
				open
				onOpenChange={vi.fn()}
				goals={goals}
				projects={projects}
				milestoneToEdit={saved}
			/>,
		);

		expect(linkedTo()).toHaveTextContent("Relocate, Japanese N3");
	});

	it("unlinks a Goal that is picked again in Edit Milestone", async () => {
		const { user } = render(
			<AddMilestoneDialog
				open
				onOpenChange={vi.fn()}
				goals={goals}
				projects={projects}
				milestoneToEdit={saved}
			/>,
		);

		await user.click(linkedTo());
		await user.click(screen.getByRole("option", { name: /relocate/i }));
		await user.keyboard("{Escape}");
		await fillAndSubmit(user, /save changes/i);

		expect(fetchMock.mock.calls[0][1].method).toBe("PUT");
		expect(body()).toMatchObject({
			id: saved.id,
			goalIds: [],
			projectIds: ["n3"],
		});
	});

	it("sends the links it opened with when only the title changes", async () => {
		const { user } = render(
			<AddMilestoneDialog
				open
				onOpenChange={vi.fn()}
				goals={goals}
				projects={projects}
				milestoneToEdit={saved}
			/>,
		);

		await user.type(screen.getByLabelText("Title"), " 2");
		await fillAndSubmit(user, /save changes/i);

		expect(body()).toMatchObject({
			title: "Moving to Japan 2",
			goalIds: ["goal-1"],
			projectIds: ["n3"],
		});
	});

	it("shows an error and stays open when the milestone is gone", async () => {
		fetchMock.mockResolvedValue({ ok: false, status: 404 });
		const onOpenChange = vi.fn();
		const { user } = render(
			<AddMilestoneDialog
				open
				onOpenChange={onOpenChange}
				goals={goals}
				projects={projects}
				milestoneToEdit={saved}
			/>,
		);

		await fillAndSubmit(user, /save changes/i);

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith("Failed to update milestone"),
		);
		expect(toast.success).not.toHaveBeenCalled();
		expect(onOpenChange).not.toHaveBeenCalled();
	});
});

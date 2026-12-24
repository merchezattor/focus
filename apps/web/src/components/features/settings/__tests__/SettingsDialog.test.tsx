import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsDialog } from "@/components/features/settings/settings-dialog";
import { render, screen, within } from "@/test/test-utils";

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("SettingsDialog", () => {
	it("names the Calendar page in the Home view choices and the week-start help", async () => {
		// The HTTP boundary: the session read answers with no session.
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("null", { status: 200 })),
		);
		const { user } = render(<SettingsDialog open onOpenChange={vi.fn()} />);

		// The label is not tied to its select, so the select is found in its group.
		const homeView = screen.getByText("Home view").parentElement as HTMLElement;
		await user.click(within(homeView).getByRole("combobox"));

		expect(
			screen.getByRole("option", { name: "Calendar" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("option", { name: /upcoming/i }),
		).not.toBeInTheDocument();
		expect(screen.queryByText(/upcoming/i)).not.toBeInTheDocument();
		expect(
			screen.getByText(/Begin your week on this day in Calendar/),
		).toBeInTheDocument();
	});
});

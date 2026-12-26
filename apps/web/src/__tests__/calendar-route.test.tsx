import { vi } from "vitest";

// The calendar's month atom reads the device clock when its module loads, so
// the clock is set before the imports below run: 09:00 local on 21 Dec 2026.
vi.hoisted(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2026, 11, 21, 9, 0, 0));
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import type { ComponentType } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Route as CalendarRoute } from "@/routes/_main/calendar";
import { routeTree } from "@/routeTree.gen";
import { createHabit, createMilestone, createTask } from "@/test/fixtures";
import { render, screen, waitFor } from "@/test/test-utils";

/** The HTTP boundary: what the server answers to each read the page makes. */
function stubApi(options: { vacationsFail?: boolean } = {}) {
	const body = (url: string) => {
		if (url.startsWith("/api/tasks")) {
			return {
				tasks: [
					createTask({
						title: "Plan the week",
						planDate: new Date(2026, 11, 5),
					}),
				],
			};
		}
		if (url.startsWith("/api/projects")) return { projects: [] };
		if (url.startsWith("/api/milestones")) {
			return {
				milestones: [
					createMilestone({
						title: "Ship it",
						targetDate: new Date(2026, 11, 9),
					}),
				],
			};
		}
		if (url.startsWith("/api/vacations")) {
			return {
				vacations: [
					{
						id: "v1",
						title: "Chiang Mai",
						startDate: "2026-12-10",
						endDate: "2026-12-12",
					},
				],
			};
		}
		if (url.startsWith("/api/habits/check-ins")) {
			return { checkIns: [{ habitId: "h1", date: "2026-12-05" }] };
		}
		if (url.startsWith("/api/habits")) {
			return {
				habits: [
					createHabit({
						id: "h1",
						title: "Meditate",
						emoji: "🧘",
						orderNum: 0,
					}),
				],
			};
		}
		throw new Error(`Unexpected request: ${url}`);
	};
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string) =>
			options.vacationsFail && url.startsWith("/api/vacations")
				? { ok: false, status: 500, json: async () => ({}) }
				: { ok: true, json: async () => body(url) },
		),
	);
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("the Calendar page", () => {
	it("shows the month calendar with tasks, Milestones and the Habit strip under the Calendar header", async () => {
		stubApi();
		const Page = CalendarRoute.options.component as ComponentType;
		const queryClient = new QueryClient({
			defaultOptions: { queries: { retry: false } },
		});
		const { user } = render(
			<QueryClientProvider client={queryClient}>
				<SidebarProvider>
					<Page />
				</SidebarProvider>
			</QueryClientProvider>,
		);

		expect(await screen.findByText("Plan the week")).toBeInTheDocument();
		expect(screen.getByText("Ship it")).toBeInTheDocument();
		// The header names the page, and nothing on it says Upcoming.
		expect(screen.getByText("Calendar")).toHaveAttribute(
			"aria-current",
			"page",
		);
		expect(screen.queryByText(/upcoming/i)).not.toBeInTheDocument();

		// The Habit emoji strip shows the Check-in, and the day opens the picker.
		const day = screen.getByRole("button", {
			name: "Habits on December 5th, 2026",
		});
		await waitFor(() => expect(day).toHaveTextContent("🧘"));
		await user.click(day);
		expect(
			await screen.findByRole("button", { name: /Meditate/ }),
		).toHaveAttribute("aria-pressed", "true");
	});

	it("shows 🏖️ on the days of a Vacation the API reports, and on no other day", async () => {
		stubApi();
		const Page = CalendarRoute.options.component as ComponentType;
		const queryClient = new QueryClient({
			defaultOptions: { queries: { retry: false } },
		});
		render(
			<QueryClientProvider client={queryClient}>
				<SidebarProvider>
					<Page />
				</SidebarProvider>
			</QueryClientProvider>,
		);

		await waitFor(() =>
			expect(
				screen
					.getAllByRole("img", { name: /^Vacation on / })
					.map((m) => m.getAttribute("aria-label")),
			).toEqual([
				"Vacation on December 10th, 2026",
				"Vacation on December 11th, 2026",
				"Vacation on December 12th, 2026",
			]),
		);
	});

	it("still shows the calendar, with no marker, when the Vacations fail to load", async () => {
		stubApi({ vacationsFail: true });
		const Page = CalendarRoute.options.component as ComponentType;
		const queryClient = new QueryClient({
			defaultOptions: { queries: { retry: false } },
		});
		render(
			<QueryClientProvider client={queryClient}>
				<SidebarProvider>
					<Page />
				</SidebarProvider>
			</QueryClientProvider>,
		);

		expect(await screen.findByText("Plan the week")).toBeInTheDocument();
		expect(
			screen.queryAllByRole("img", { name: /^Vacation on / }),
		).toHaveLength(0);
	});

	it("serves the page at /calendar and has no /upcoming route to serve or redirect", () => {
		const router = createRouter({
			routeTree,
			context: { queryClient: new QueryClient() },
		});
		const paths: string[] = Object.keys(router.routesByPath);
		const ids: string[] = Object.keys(router.routesById);

		expect(router.routesByPath["/calendar"]).toBe(CalendarRoute);
		expect(paths).not.toContain("/upcoming");
		expect(ids).not.toContain("/_main/upcoming");
	});
});

import { vi } from "vitest";

// Today reads the device clock for its local date: 09:00 local on 21 Dec 2026.
vi.hoisted(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2026, 11, 21, 9, 0, 0));
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Route as TodayRoute } from "@/routes/_main/index";
import {
	createHabit,
	createHabitStreak,
	createProject,
	createTask,
} from "@/test/fixtures";
import { render, screen } from "@/test/test-utils";
import type { Vacation } from "@/types";

/** The HTTP boundary: what the server answers to each read the page makes. */
function stubApi(vacations: Vacation[] | "fail") {
	const body = (url: string) => {
		if (url.startsWith("/api/tasks/counts")) {
			return { counts: { backlogCount: 0, todayCount: 0, projectCounts: {} } };
		}
		if (url.startsWith("/api/tasks")) {
			return { tasks: [createTask({ title: "Write the plan" })] };
		}
		if (url.startsWith("/api/projects/stats")) return { stats: [] };
		if (url.startsWith("/api/projects")) {
			return { projects: [createProject({ name: "Focus" })] };
		}
		if (url.startsWith("/api/milestones")) return { milestones: [] };
		if (url.startsWith("/api/goals")) return { goals: [] };
		if (url.startsWith("/api/habits/streaks")) {
			return { streaks: { h1: createHabitStreak({ streak: 4 }) } };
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
		if (url.startsWith("/api/vacations")) {
			if (vacations === "fail") return null;
			return { vacations };
		}
		throw new Error(`Unexpected request: ${url}`);
	};
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string) => {
			const json = body(url);
			return json === null
				? { ok: false, status: 500, json: async () => ({}) }
				: { ok: true, json: async () => json };
		}),
	);
}

function renderToday() {
	const Page = TodayRoute.options.component as ComponentType;
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={queryClient}>
			<SidebarProvider>
				<Page />
			</SidebarProvider>
		</QueryClientProvider>,
	);
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("the Today page", () => {
	it("shows the Vacation chip when the API reports a Vacation covering the device's today", async () => {
		stubApi([
			{
				id: "v1",
				title: "Chiang Mai",
				startDate: "2026-12-18",
				endDate: "2026-12-30",
			},
		]);
		renderToday();

		expect(await screen.findByTestId("vacation-chip")).toHaveTextContent(
			"🏖️ Vacation until Dec 30",
		);
		expect(screen.getByText("Meditate")).toBeInTheDocument();
	});

	it("shows the Habits group and no chip when no Vacation covers today", async () => {
		stubApi([
			{
				id: "v1",
				title: null,
				startDate: "2026-12-10",
				endDate: "2026-12-20",
			},
		]);
		renderToday();

		expect(await screen.findByText("Meditate")).toBeInTheDocument();
		expect(screen.queryByTestId("vacation-chip")).not.toBeInTheDocument();
	});

	it("still shows the Habits group, with no chip, when the Vacations fail to load", async () => {
		stubApi("fail");
		renderToday();

		expect(await screen.findByText("Meditate")).toBeInTheDocument();
		expect(screen.queryByTestId("vacation-chip")).not.toBeInTheDocument();
	});
});

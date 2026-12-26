import { queryOptions } from "@tanstack/react-query";
import type { ProjectStat } from "@/lib/storage";
import type {
	Goal,
	Habit,
	HabitCheckIn,
	HabitStreak,
	MilestoneWithLinks,
	Project,
	Task,
	Vacation,
} from "@/types";
import { apiGet } from "./api";

export interface TaskCounts {
	backlogCount: number;
	todayCount: number;
	projectCounts: Record<string, number>;
}

/** Every task list (Backlog, Completed, Today, Calendar) shares this prefix. */
export const TASKS_QUERY_KEY = ["tasks"] as const;

export const tasksQuery = (status?: "cold" | "done") =>
	queryOptions({
		queryKey: [...TASKS_QUERY_KEY, status ?? "active"],
		queryFn: () =>
			apiGet<{ tasks: Task[] }>(
				`/api/tasks${status ? `?status=${status}` : ""}`,
			).then((d) => d.tasks),
	});

export const projectsQuery = (all = false) =>
	queryOptions({
		queryKey: ["projects", all ? "all" : "actionable"],
		queryFn: () =>
			apiGet<{ projects: Project[] }>(
				`/api/projects${all ? "?all=true" : ""}`,
			).then((d) => d.projects),
	});

export const PROJECT_STATS_QUERY_KEY = ["projectStats"] as const;

export const projectStatsQuery = (
	scope: "actionable" | "working" = "actionable",
) =>
	queryOptions({
		queryKey: [...PROJECT_STATS_QUERY_KEY, scope],
		queryFn: () =>
			apiGet<{ stats: ProjectStat[] }>(
				`/api/projects/stats?scope=${scope}`,
			).then((d) => d.stats),
	});

export const goalsQuery = () =>
	queryOptions({
		queryKey: ["goals"],
		queryFn: () => apiGet<{ goals: Goal[] }>("/api/goals").then((d) => d.goals),
	});

/**
 * Every Habit query shares the `["habits"]` key prefix, so one invalidation of
 * it refreshes the Habits, their Streaks and the calendar's Check-ins.
 */
export const HABITS_QUERY_KEY = ["habits"] as const;

export const habitsQuery = () =>
	queryOptions({
		queryKey: HABITS_QUERY_KEY,
		queryFn: () =>
			apiGet<{ habits: Habit[] }>("/api/habits").then((d) => d.habits),
	});

/** `today` is the user's local date; the server has no clock of its own. */
export const habitStreaksQuery = (today: string) =>
	queryOptions({
		queryKey: [...HABITS_QUERY_KEY, "streaks", today],
		queryFn: () =>
			apiGet<{ streaks: Record<string, HabitStreak> }>(
				`/api/habits/streaks?today=${encodeURIComponent(today)}`,
			).then((d) => d.streaks),
	});

/** The Check-ins from `from` to `to`, local dates (YYYY-MM-DD), both included. */
export const habitCheckInsQuery = (from: string, to: string) =>
	queryOptions({
		queryKey: [...HABITS_QUERY_KEY, "check-ins", from, to],
		queryFn: () =>
			apiGet<{ checkIns: HabitCheckIn[] }>(
				`/api/habits/check-ins?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
			).then((d) => d.checkIns),
	});

/**
 * The user's Vacations, read-only (ADR 0009). Outside the `["habits"]` prefix:
 * the web never writes them, so no Check-in has to refresh them.
 */
export const vacationsQuery = () =>
	queryOptions({
		queryKey: ["vacations"],
		queryFn: () =>
			apiGet<{ vacations: Vacation[] }>("/api/vacations").then(
				(d) => d.vacations,
			),
	});

export const milestonesQuery = () =>
	queryOptions({
		queryKey: ["milestones"],
		queryFn: () =>
			apiGet<{ milestones: MilestoneWithLinks[] }>("/api/milestones").then(
				(d) => d.milestones,
			),
	});

export const TASK_COUNTS_QUERY_KEY = ["taskCounts"] as const;

export const taskCountsQuery = () =>
	queryOptions({
		queryKey: TASK_COUNTS_QUERY_KEY,
		queryFn: () =>
			apiGet<{ counts: TaskCounts }>("/api/tasks/counts").then((d) => d.counts),
	});

export const unreadCountQuery = () =>
	queryOptions({
		queryKey: ["unreadCount"],
		queryFn: () =>
			apiGet<{ count: number }>("/api/actions/unread-count").then(
				(d) => d.count,
			),
	});

export interface ActivityAction {
	id: string;
	entityId: string;
	entityType: string;
	actorId: string;
	actorType: string;
	actionType: string;
	changes?: unknown;
	metadata?: unknown;
	comment?: string | null;
	isRead: boolean;
	createdAt: string;
	userId: string;
}

export const actionsQuery = (params?: {
	limit?: number;
	entityType?: string;
}) =>
	queryOptions({
		queryKey: ["actions", params ?? {}],
		queryFn: () => {
			const sp = new URLSearchParams({ includeOwn: "true" });
			if (params?.limit) sp.set("limit", String(params.limit));
			if (params?.entityType) sp.set("entityType", params.entityType);
			return apiGet<{ actions: ActivityAction[] }>(
				`/api/actions?${sp.toString()}`,
			).then((d) => d.actions);
		},
	});

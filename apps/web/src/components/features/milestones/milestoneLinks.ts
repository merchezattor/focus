import type { Goal, MilestoneLinks, Project } from "@/types";

/** A linked Goal, Project or Group, ready to show as a chip. */
export interface ResolvedLink {
	/** Encoded value: "goal:<uuid>" | "project:<uuid>" */
	value: string;
	name: string;
	color: string;
}

/** The picker's values: "goal:<uuid>" and "project:<uuid>", the Parent encoding. */
export function encodeLinks(links: MilestoneLinks): string[] {
	return [
		...links.goalIds.map((id) => `goal:${id}`),
		...links.projectIds.map((id) => `project:${id}`),
	];
}

export function decodeLinks(values: string[]): MilestoneLinks {
	const goalIds: string[] = [];
	const projectIds: string[] = [];
	for (const value of values) {
		const [type, ...rest] = value.split(":");
		const id = rest.join(":");
		if (type === "goal") goalIds.push(id);
		if (type === "project") projectIds.push(id);
	}
	return { goalIds, projectIds };
}

function byName(a: ResolvedLink, b: ResolvedLink) {
	return a.name.localeCompare(b.name);
}

/**
 * The names behind a Milestone's links: Goals first, then Projects and Groups,
 * each by name. An id the user no longer has is skipped rather than shown blank.
 */
export function resolveMilestoneLinks(
	links: MilestoneLinks,
	goals: Goal[],
	projects: Project[],
): ResolvedLink[] {
	const linkedGoals = goals
		.filter((goal) => links.goalIds.includes(goal.id))
		.map((goal) => ({
			value: `goal:${goal.id}`,
			name: goal.name,
			color: goal.color,
		}))
		.sort(byName);
	const linkedProjects = projects
		.filter((project) => links.projectIds.includes(project.id))
		.map((project) => ({
			value: `project:${project.id}`,
			name: project.name,
			color: project.color,
		}))
		.sort(byName);
	return [...linkedGoals, ...linkedProjects];
}

import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
	type Milestone,
	type MilestoneLinksUpdate,
	milestoneLinksSchema,
} from "../../../types";
import {
	MilestoneLinkTargetNotFoundError,
	readMilestoneLinks,
} from "../../milestone-links";
import {
	createMilestone,
	deleteMilestone,
	readGoals,
	readMilestones,
	readProjects,
	updateMilestone,
} from "../../storage";
import type { MCPResponse, MCPToolHandler } from "../types";

const listMilestonesInputSchema = z.object({});

// The link lists reuse the REST schema, so an id that is not a UUID is refused
// before a handler runs. Both are optional: omitted means "leave as it is".
const linkFields = {
	goalIds: milestoneLinksSchema.shape.goalIds
		.optional()
		.describe(
			"UUIDs of the Goals this milestone is linked to. Replaces all of its Goal links; an empty array clears them; omit to leave them unchanged. Every id must be one of the user's Goals.",
		),
	projectIds: milestoneLinksSchema.shape.projectIds
		.optional()
		.describe(
			"UUIDs of the Projects or Groups this milestone is linked to. Replaces all of its Project links; an empty array clears them; omit to leave them unchanged. Every id must be one of the user's Projects or Groups.",
		),
};

/** Undefined when neither list is sent, so storage writes nothing for links. */
function linksFrom(
	args: MilestoneLinksUpdate,
): MilestoneLinksUpdate | undefined {
	if (args.goalIds === undefined && args.projectIds === undefined) {
		return undefined;
	}
	// A Milestone links to an item once, so the lists are what gets saved and
	// what the response reports: an id sent twice is one link.
	return {
		goalIds: args.goalIds && [...new Set(args.goalIds)],
		projectIds: args.projectIds && [...new Set(args.projectIds)],
	};
}

function errorResponse(action: string, error: unknown): MCPResponse {
	const message =
		error instanceof MilestoneLinkTargetNotFoundError
			? `${error.message}. Every id in goalIds must be one of your Goals and every id in projectIds one of your Projects or Groups (see focus_list_goals and focus_list_projects). Nothing was saved.`
			: error instanceof Error
				? error.message
				: "Unknown error";
	return {
		content: [{ type: "text" as const, text: `Error ${action}: ${message}` }],
		isError: true,
	};
}

const createMilestoneInputSchema = z.object({
	title: z
		.string()
		.min(1)
		.max(200)
		.describe("Milestone title. 1-200 characters."),
	description: z
		.string()
		.max(1000)
		.optional()
		.describe("Optional milestone description."),
	targetDate: z
		.string()
		.datetime()
		.describe(
			"Milestone date as an ISO 8601 timestamp. Treated as a calendar day in the UI.",
		),
	...linkFields,
});

const updateMilestoneInputSchema = z.object({
	id: z.string().uuid().describe("UUID of the milestone to update."),
	title: z
		.string()
		.min(1)
		.max(200)
		.optional()
		.describe("New milestone title. 1-200 characters."),
	description: z
		.string()
		.max(1000)
		.optional()
		.describe("New milestone description."),
	targetDate: z
		.string()
		.datetime()
		.optional()
		.describe(
			"New milestone date as an ISO 8601 timestamp. Treated as a calendar day in the UI.",
		),
	...linkFields,
});

const deleteMilestoneInputSchema = z.object({
	id: z.string().uuid().describe("UUID of the milestone to delete."),
});

export const focusListMilestones: MCPToolHandler<
	z.infer<typeof listMilestonesInputSchema>
> = async (_args, context): Promise<MCPResponse> => {
	try {
		const userId = context.user.id;
		const [milestones, links, goals, projects] = await Promise.all([
			readMilestones(userId),
			readMilestoneLinks(userId),
			readGoals(userId),
			readProjects(userId),
		]);
		const goalNames = new Map(goals.map((goal) => [goal.id, goal.name]));
		const projectNames = new Map(
			projects.map((project) => [project.id, project.name]),
		);
		// Each id comes with its name so the agent needs no further lookup. An id
		// with no row (deleted a moment ago) is skipped, as the web does.
		const nameAndSortLinks = (ids: string[], names: Map<string, string>) =>
			ids
				.flatMap((id) => {
					const name = names.get(id);
					return name === undefined ? [] : [{ id, name }];
				})
				.sort((a, b) => a.name.localeCompare(b.name));
		const data = milestones.map((milestone) => ({
			...milestone,
			goals: nameAndSortLinks(links[milestone.id]?.goalIds ?? [], goalNames),
			projects: nameAndSortLinks(
				links[milestone.id]?.projectIds ?? [],
				projectNames,
			),
		}));
		return {
			content: [
				{
					type: "text" as const,
					text: JSON.stringify({ success: true, data }),
				},
			],
		};
	} catch (error) {
		return errorResponse("listing milestones", error);
	}
};

export const focusCreateMilestone: MCPToolHandler<
	z.infer<typeof createMilestoneInputSchema>
> = async (args, context): Promise<MCPResponse> => {
	try {
		const now = new Date();
		const milestone: Milestone = {
			id: randomUUID(),
			title: args.title,
			description: args.description,
			targetDate: new Date(args.targetDate),
			createdAt: now,
			updatedAt: now,
		};

		const links = linksFrom(args);

		await createMilestone(
			milestone,
			context.user.id,
			context.actorType,
			context.tokenName,
			links,
		);

		return {
			content: [
				{
					type: "text" as const,
					text: JSON.stringify({
						success: true,
						data: {
							...milestone,
							goalIds: links?.goalIds ?? [],
							projectIds: links?.projectIds ?? [],
						},
					}),
				},
			],
		};
	} catch (error) {
		return errorResponse("creating milestone", error);
	}
};

export const focusUpdateMilestone: MCPToolHandler<
	z.infer<typeof updateMilestoneInputSchema>
> = async (args, context): Promise<MCPResponse> => {
	try {
		const updates: Partial<Milestone> = {};
		if (args.title !== undefined) updates.title = args.title;
		if (args.description !== undefined) updates.description = args.description;
		if (args.targetDate !== undefined)
			updates.targetDate = new Date(args.targetDate);
		const links = linksFrom(args);

		await updateMilestone(
			args.id,
			updates,
			context.user.id,
			context.actorType,
			context.tokenName,
			links,
		);

		return {
			content: [
				{
					type: "text" as const,
					text: JSON.stringify({
						success: true,
						data: { id: args.id, ...updates, ...links },
					}),
				},
			],
		};
	} catch (error) {
		return errorResponse("updating milestone", error);
	}
};

export const focusDeleteMilestone: MCPToolHandler<
	z.infer<typeof deleteMilestoneInputSchema>
> = async (args, context): Promise<MCPResponse> => {
	try {
		await deleteMilestone(
			args.id,
			context.user.id,
			context.actorType,
			context.tokenName,
		);

		return {
			content: [
				{
					type: "text" as const,
					text: JSON.stringify({ success: true, id: args.id }),
				},
			],
		};
	} catch (error) {
		return {
			content: [
				{
					type: "text" as const,
					text: `Error deleting milestone: ${
						error instanceof Error ? error.message : "Unknown error"
					}`,
				},
			],
			isError: true,
		};
	}
};

export const milestoneTools = [
	{
		name: "focus_list_milestones",
		description:
			"List all milestones. Each carries `goals` and `projects`: the Goals and Projects/Groups it is linked to, as { id, name }.",
		schema: listMilestonesInputSchema,
		handler: focusListMilestones,
	},
	{
		name: "focus_create_milestone",
		description:
			"Create a new milestone, optionally linked to Goals (goalIds) and Projects or Groups (projectIds).",
		schema: createMilestoneInputSchema,
		handler: focusCreateMilestone,
	},
	{
		name: "focus_update_milestone",
		description:
			"Update a milestone by ID. goalIds and projectIds each replace that kind of link in full; an empty array clears it; omitting it leaves it unchanged.",
		schema: updateMilestoneInputSchema,
		handler: focusUpdateMilestone,
	},
	{
		name: "focus_delete_milestone",
		description: "Delete a milestone by ID.",
		schema: deleteMilestoneInputSchema,
		handler: focusDeleteMilestone,
	},
];

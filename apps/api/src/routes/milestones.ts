import {
	MilestoneLinkTargetNotFoundError,
	MilestoneNotFoundError,
	readMilestoneLinks,
} from "@focus/core/milestone-links";
import {
	createMilestone,
	deleteMilestone,
	readMilestones,
	updateMilestone,
} from "@focus/core/storage";
import {
	type Milestone,
	type MilestoneLinksUpdate,
	milestoneLinksSchema,
	milestoneSchema,
} from "@focus/core/types";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { type AppEnv, requireAuth } from "../auth-context";

const linksInputSchema = milestoneLinksSchema.partial();

function parseLinks(
	body: unknown,
):
	| { ok: true; links: MilestoneLinksUpdate | undefined }
	| { ok: false; details: unknown } {
	const result = linksInputSchema.safeParse(body);
	if (!result.success) return { ok: false, details: result.error.format() };
	const { goalIds, projectIds } = result.data;
	const sent = goalIds !== undefined || projectIds !== undefined;
	return { ok: true, links: sent ? result.data : undefined };
}

function notFoundResponse(c: Context, error: unknown) {
	if (
		error instanceof MilestoneLinkTargetNotFoundError ||
		error instanceof MilestoneNotFoundError
	) {
		return c.json({ error: error.message }, 404);
	}
	return undefined;
}

const createMilestoneSchema = milestoneSchema.omit({
	id: true,
	createdAt: true,
	updatedAt: true,
	targetDate: true,
});

const milestoneDateSchema = z.object({
	targetDate: z
		.string()
		.datetime()
		.transform((value) => new Date(value)),
});

const updateMilestoneSchema = z.object({
	title: z.string().min(1).max(200).optional(),
	description: z.string().max(1000).optional(),
	targetDate: z
		.string()
		.datetime()
		.optional()
		.transform((value) => (value ? new Date(value) : undefined)),
	createdAt: z.date().optional(),
	updatedAt: z.date().optional(),
});

export const milestonesRouter = new Hono<AppEnv>();

milestonesRouter.use("*", requireAuth);

milestonesRouter.get("/", async (c) => {
	try {
		const { user } = c.get("auth");
		const [milestones, links] = await Promise.all([
			readMilestones(user.id),
			readMilestoneLinks(user.id),
		]);
		return c.json({
			milestones: milestones.map((milestone) => ({
				...milestone,
				goalIds: links[milestone.id]?.goalIds ?? [],
				projectIds: links[milestone.id]?.projectIds ?? [],
			})),
		});
	} catch (error) {
		console.error("Failed to read milestones:", error);
		return c.json({ error: "Failed to read milestones" }, 500);
	}
});

milestonesRouter.post("/", async (c) => {
	try {
		const { user, actorType, tokenName } = c.get("auth");
		const body = await c.req.json();

		const fieldsResult = createMilestoneSchema.safeParse(body);
		const dateResult = milestoneDateSchema.safeParse(body);
		const linksResult = parseLinks(body);

		if (!linksResult.ok) {
			return c.json(
				{ error: "Invalid milestone data", details: linksResult.details },
				400,
			);
		}
		if (!fieldsResult.success || !dateResult.success) {
			return c.json(
				{
					error: "Invalid milestone data",
					details: {
						fields: fieldsResult.success
							? undefined
							: fieldsResult.error.format(),
						targetDate: dateResult.success
							? undefined
							: dateResult.error.format(),
					},
				},
				400,
			);
		}

		const newMilestone: Milestone = {
			...fieldsResult.data,
			id: crypto.randomUUID(),
			targetDate: dateResult.data.targetDate,
			createdAt: new Date(),
			updatedAt: new Date(),
		};

		const links = {
			goalIds: linksResult.links?.goalIds ?? [],
			projectIds: linksResult.links?.projectIds ?? [],
		};
		await createMilestone(newMilestone, user.id, actorType, tokenName, links);
		return c.json({ milestone: { ...newMilestone, ...links } }, 201);
	} catch (error) {
		const notFound = notFoundResponse(c, error);
		if (notFound) return notFound;
		console.error("Failed to create milestone:", error);
		return c.json({ error: "Failed to create milestone" }, 500);
	}
});

milestonesRouter.put("/", async (c) => {
	try {
		const { user, actorType, tokenName } = c.get("auth");
		const body = await c.req.json();
		const { id, ...data } = body;

		if (!id) {
			return c.json({ error: "Milestone ID is required" }, 400);
		}

		const result = updateMilestoneSchema.safeParse(data);
		if (!result.success) {
			return c.json(
				{ error: "Invalid milestone data", details: result.error.format() },
				400,
			);
		}

		const linksResult = parseLinks(data);
		if (!linksResult.ok) {
			return c.json(
				{ error: "Invalid milestone data", details: linksResult.details },
				400,
			);
		}

		await updateMilestone(
			id,
			result.data,
			user.id,
			actorType,
			tokenName,
			linksResult.links,
		);
		return c.json({ success: true });
	} catch (error) {
		const notFound = notFoundResponse(c, error);
		if (notFound) return notFound;
		console.error("Failed to update milestone:", error);
		return c.json({ error: "Failed to update milestone" }, 500);
	}
});

milestonesRouter.delete("/", async (c) => {
	try {
		const { user, actorType, tokenName } = c.get("auth");
		const id = c.req.query("id");

		if (!id) {
			return c.json({ error: "Milestone ID is required" }, 400);
		}

		await deleteMilestone(id, user.id, actorType, tokenName);
		return c.json({ success: true });
	} catch (error) {
		const notFound = notFoundResponse(c, error);
		if (notFound) return notFound;
		console.error("Failed to delete milestone:", error);
		return c.json({ error: "Failed to delete milestone" }, 500);
	}
});

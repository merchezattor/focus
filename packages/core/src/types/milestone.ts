import { z } from "zod";

export const milestoneSchema = z.object({
	id: z.string().uuid(),
	title: z.string().min(1).max(200),
	description: z.string().max(1000).optional(),
	targetDate: z.date(),
	createdAt: z.date(),
	updatedAt: z.date(),
});

export type Milestone = z.infer<typeof milestoneSchema>;

/** The Goals and Projects (Groups included) a Milestone is linked to. */
export const milestoneLinksSchema = z.object({
	goalIds: z.array(z.string().uuid()).max(100),
	projectIds: z.array(z.string().uuid()).max(100),
});

export type MilestoneLinks = z.infer<typeof milestoneLinksSchema>;

export type MilestoneWithLinks = Milestone & MilestoneLinks;

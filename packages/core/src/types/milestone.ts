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

export const milestoneLinksSchema = z.object({
	goalIds: z.array(z.string().uuid()),
	projectIds: z.array(z.string().uuid()),
});

export type MilestoneLinks = z.infer<typeof milestoneLinksSchema>;

/** A list left out leaves that kind of link unchanged; an empty list clears it. */
export type MilestoneLinksUpdate = Partial<MilestoneLinks>;

export type MilestoneWithLinks = Milestone & MilestoneLinks;

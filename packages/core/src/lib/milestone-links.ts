import { and, eq, inArray, isNotNull, or } from "drizzle-orm";
import { getDb } from "../db";
import { goals, milestoneLinks, milestones, projects } from "../db/schema";
import type { MilestoneLinks, MilestoneLinksUpdate } from "../types";

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

export class MilestoneNotFoundError extends Error {
	constructor() {
		super("Milestone not found");
		this.name = "MilestoneNotFoundError";
	}
}

export class MilestoneLinkTargetNotFoundError extends Error {
	constructor() {
		super("Goal or project not found");
		this.name = "MilestoneLinkTargetNotFoundError";
	}
}

/**
 * The user's Milestone links, grouped by Milestone id. A Milestone with no
 * links has no entry. Scoped by the link's owner, so another user's links are
 * never returned.
 */
export async function readMilestoneLinks(
	userId: string,
): Promise<Record<string, MilestoneLinks>> {
	const rows = await getDb()
		.select({
			milestoneId: milestoneLinks.milestoneId,
			goalId: milestoneLinks.goalId,
			projectId: milestoneLinks.projectId,
		})
		.from(milestoneLinks)
		.where(eq(milestoneLinks.userId, userId));

	const byMilestone: Record<string, MilestoneLinks> = {};
	for (const row of rows) {
		const entry = byMilestone[row.milestoneId] ?? {
			goalIds: [],
			projectIds: [],
		};
		byMilestone[row.milestoneId] = entry;
		if (row.goalId) entry.goalIds.push(row.goalId);
		if (row.projectId) entry.projectIds.push(row.projectId);
	}
	return byMilestone;
}

/**
 * Replace the Milestone's Goal links with `links.goalIds` and its Project links
 * with `links.projectIds`. A list left out keeps that kind as it is; an empty
 * list clears it. The foreign keys only prove a row exists, so the Milestone,
 * every Goal and every Project are looked up by id AND owner first; one that is
 * not the caller's fails with nothing written. Run it inside the transaction of
 * the Milestone write.
 */
export async function replaceMilestoneLinks(
	tx: DbOrTx,
	milestoneId: string,
	links: MilestoneLinksUpdate,
	userId: string,
): Promise<void> {
	if (links.goalIds === undefined && links.projectIds === undefined) return;

	const goalIds = links.goalIds && [...new Set(links.goalIds)];
	const projectIds = links.projectIds && [...new Set(links.projectIds)];

	const owned = await tx
		.select({ id: milestones.id })
		.from(milestones)
		.where(and(eq(milestones.id, milestoneId), eq(milestones.userId, userId)))
		.limit(1);
	if (owned.length === 0) throw new MilestoneNotFoundError();

	if (goalIds && goalIds.length > 0) {
		const found = await tx
			.select({ id: goals.id })
			.from(goals)
			.where(and(inArray(goals.id, goalIds), eq(goals.userId, userId)));
		if (found.length !== goalIds.length) {
			throw new MilestoneLinkTargetNotFoundError();
		}
	}
	if (projectIds && projectIds.length > 0) {
		const found = await tx
			.select({ id: projects.id })
			.from(projects)
			.where(
				and(inArray(projects.id, projectIds), eq(projects.userId, userId)),
			);
		if (found.length !== projectIds.length) {
			throw new MilestoneLinkTargetNotFoundError();
		}
	}

	const replacedKinds = [
		...(goalIds ? [isNotNull(milestoneLinks.goalId)] : []),
		...(projectIds ? [isNotNull(milestoneLinks.projectId)] : []),
	];
	await tx
		.delete(milestoneLinks)
		.where(
			and(
				eq(milestoneLinks.milestoneId, milestoneId),
				eq(milestoneLinks.userId, userId),
				or(...replacedKinds),
			),
		);

	const rows = [
		...(goalIds ?? []).map((goalId) => ({
			id: crypto.randomUUID(),
			milestoneId,
			goalId,
			projectId: null,
			userId,
		})),
		...(projectIds ?? []).map((projectId) => ({
			id: crypto.randomUUID(),
			milestoneId,
			goalId: null,
			projectId,
			userId,
		})),
	];
	if (rows.length > 0) await tx.insert(milestoneLinks).values(rows);
}

import {
	and,
	asc,
	count,
	desc,
	eq,
	gt,
	gte,
	ilike,
	inArray,
	isNull,
	lt,
	lte,
	ne,
	notInArray,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import { getDb } from "../db";
import {
	apiTokens,
	comments,
	goals,
	milestones,
	projects,
	tasks,
} from "../db/schema";
import type {
	Comment,
	Goal,
	Milestone,
	MilestoneLinksUpdate,
	Project,
	Task,
} from "../types";

import { type ActionType, type ActorType, logAction } from "./actions";
import { GoalNotFoundError } from "./habits";
import {
	type DbOrTx,
	MilestoneNotFoundError,
	replaceMilestoneLinks,
} from "./milestone-links";

export interface ProjectStat {
	projectId: string;
	name: string;
	color: string;
	priority: "p1" | "p2" | "p3" | "p4";
	doneCount: number;
	inProgressCount: number;
	backlogCount: number;
	totalCount: number;
}

type DbTask = typeof tasks.$inferSelect;

/**
 * Something a task or project points at does not exist or belongs to another
 * user: the caller cannot tell which.
 */
export class ReferenceNotFoundError extends Error {
	constructor(reference: string) {
		super(`${reference} not found`);
		this.name = "ReferenceNotFoundError";
	}
}

export class ProjectNotFoundError extends Error {
	constructor() {
		super("Project not found");
		this.name = "ProjectNotFoundError";
	}
}

/**
 * A foreign key only proves that a row exists, so look the ids up by owner too.
 * Empty ids are skipped: clearing a reference needs no check.
 */
async function assertOwned(
	table: typeof projects | typeof tasks | typeof goals,
	reference: string,
	ids: Array<string | null | undefined>,
	userId: string,
): Promise<void> {
	const wanted = [...new Set(ids.filter((id): id is string => !!id))];
	if (wanted.length === 0) return;

	const found = await getDb()
		.select({ id: table.id })
		.from(table)
		.where(and(inArray(table.id, wanted), eq(table.userId, userId)));
	if (found.length !== wanted.length) {
		throw new ReferenceNotFoundError(reference);
	}
}

/**
 * For an update that sends no fields: it writes nothing, so no matched row tells
 * whether the item is there.
 */
async function isOwned(
	table: typeof goals | typeof milestones,
	id: string,
	userId: string,
): Promise<boolean> {
	const found = await getDb()
		.select({ id: table.id })
		.from(table)
		.where(and(eq(table.id, id), eq(table.userId, userId)));
	return found.length > 0;
}

async function assertTaskReferencesOwned(
	list: Array<Pick<Partial<Task>, "projectId" | "parentId">>,
	userId: string,
): Promise<void> {
	await assertOwned(
		projects,
		"Project",
		list.map((task) => task.projectId),
		userId,
	);
	await assertOwned(
		tasks,
		"Parent task",
		list.map((task) => task.parentId),
		userId,
	);
}

async function assertProjectParentOwned(
	project: Pick<Partial<Project>, "goalId" | "parentProjectId">,
	userId: string,
): Promise<void> {
	await assertOwned(goals, "Goal", [project.goalId], userId);
	await assertOwned(
		projects,
		"Parent project",
		[project.parentProjectId],
		userId,
	);
}

function mapDbProject(p: typeof projects.$inferSelect): Project {
	return {
		id: p.id,
		name: p.name,
		color: p.color,
		kind: p.kind,
		priority: p.priority,
		description: p.description || undefined,
		status: p.status,
		isFavorite: p.isFavorite,
		goalId: p.goalId || undefined,
		parentProjectId: p.parentProjectId || undefined,
		viewType: (p.view_type as "list" | "board" | "roadmap") || "list",
		createdAt: p.createdAt,
		updatedAt: p.updatedAt,
	};
}

function mapDbTask(t: DbTask, taskComments: Comment[] = []): Task {
	return {
		id: t.id,
		title: t.title,
		description: t.description || undefined,
		status: t.status || "todo",
		projectId: t.project_id,
		parentId: t.parent_id,
		priority: t.priority,
		dueDate: t.due_date,
		planDate: t.plan_date,
		completedAt: t.completed_at,
		orderNum: t.order_num ?? 0,
		createdAt: t.created_at,
		updatedAt: t.updated_at,
		comments: taskComments,
	};
}

function mapDbMilestone(m: typeof milestones.$inferSelect): Milestone {
	return {
		id: m.id,
		title: m.title,
		description: m.description || undefined,
		targetDate: m.target_date,
		createdAt: m.createdAt,
		updatedAt: m.updatedAt,
	};
}

function groupCommentsByTaskId(
	dbComments: (typeof comments.$inferSelect)[],
): Record<string, Comment[]> {
	const commentsByTaskId: Record<string, Comment[]> = {};

	for (const c of dbComments) {
		if (!commentsByTaskId[c.task_id]) {
			commentsByTaskId[c.task_id] = [];
		}
		commentsByTaskId[c.task_id].push({
			id: c.id,
			content: c.content,
			postedAt: c.posted_at,
			userId: c.userId || undefined,
			actorType: c.actorType || undefined,
		});
	}

	return commentsByTaskId;
}

// ... existing code ...

export async function getTaskCounts(userId: string): Promise<{
	backlogCount: number;
	todayCount: number;
	projectCounts: Record<string, number>;
}> {
	// Backlog: tasks with status "cold"
	const backlogResult = await getDb()
		.select({ value: count() })
		.from(tasks)
		.where(and(eq(tasks.userId, userId), eq(tasks.status, "cold")));

	// Today: planDate is today
	const todayStart = new Date();
	todayStart.setHours(0, 0, 0, 0);
	const todayEnd = new Date();
	todayEnd.setHours(23, 59, 59, 999);

	const todayResult = await getDb()
		.select({ value: count() })
		.from(tasks)
		.where(
			and(
				eq(tasks.userId, userId),
				notInArray(tasks.status, ["done", "cold", "archived"]),
				gte(tasks.plan_date, todayStart),
				lte(tasks.plan_date, todayEnd),
			),
		);

	const projectCountsResult = await getDb()
		.select({ projectId: tasks.project_id, value: count() })
		.from(tasks)
		.where(
			and(
				eq(tasks.userId, userId),
				notInArray(tasks.status, ["done", "cold", "archived"]),
				sql`${tasks.project_id} IS NOT NULL`,
			),
		)
		.groupBy(tasks.project_id);

	const projectCounts: Record<string, number> = {};
	for (const row of projectCountsResult) {
		if (row.projectId) {
			projectCounts[row.projectId] = Number(row.value);
		}
	}

	return {
		backlogCount: Number(backlogResult[0]?.value || 0),
		todayCount: Number(todayResult[0]?.value || 0),
		projectCounts,
	};
}

export async function readProjects(userId: string): Promise<Project[]> {
	const dbProjects = await getDb()
		.select()
		.from(projects)
		.where(eq(projects.userId, userId))
		.orderBy(projects.priority, desc(projects.createdAt));
	return dbProjects.map(mapDbProject);
}

export async function readActionableProjects(
	userId: string,
): Promise<Project[]> {
	const dbProjects = await getDb()
		.select()
		.from(projects)
		.where(and(eq(projects.userId, userId), eq(projects.kind, "project")))
		.orderBy(projects.priority, desc(projects.createdAt));
	return dbProjects.map(mapDbProject);
}

export async function createProject(
	project: Project,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	await assertProjectParentOwned(project, userId);

	await getDb().insert(projects).values({
		id: project.id,
		name: project.name,
		color: project.color,
		kind: project.kind,
		priority: project.priority,
		description: project.description,
		status: project.status,
		isFavorite: project.isFavorite,
		goalId: project.goalId,
		parentProjectId: project.parentProjectId,
		view_type: project.viewType,
		createdAt: project.createdAt,
		updatedAt: project.updatedAt,
		userId: userId,
	});

	logAction({
		entityId: project.id,
		entityType: "project",
		actorId: userId,
		actorType: actorType,
		actionType: "create",
		changes: { name: project.name },
		metadata: { name: project.name, tokenName },
		userId: userId,
	});
}

export async function updateProject(
	id: string,
	updates: Partial<Project> & {
		goalId?: string | null;
		parentProjectId?: string | null;
	},
	actorId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	const [current] = await getDb()
		.select({
			goalId: projects.goalId,
			parentProjectId: projects.parentProjectId,
		})
		.from(projects)
		.where(and(eq(projects.id, id), eq(projects.userId, actorId)));
	if (!current) throw new ProjectNotFoundError();

	const dbUpdates: any = {};
	if (updates.name !== undefined) dbUpdates.name = updates.name;
	if (updates.description !== undefined)
		dbUpdates.description = updates.description;
	if (updates.color !== undefined) dbUpdates.color = updates.color;
	if (updates.kind !== undefined) dbUpdates.kind = updates.kind;
	if (updates.priority !== undefined) dbUpdates.priority = updates.priority;
	if (updates.status !== undefined) dbUpdates.status = updates.status;
	if (updates.isFavorite !== undefined)
		dbUpdates.isFavorite = updates.isFavorite;
	if (updates.goalId !== undefined) dbUpdates.goalId = updates.goalId;
	if (updates.parentProjectId !== undefined)
		dbUpdates.parentProjectId = updates.parentProjectId;
	if (updates.viewType !== undefined) dbUpdates.view_type = updates.viewType;

	if (updates.updatedAt !== undefined) dbUpdates.updatedAt = updates.updatedAt;

	// The Edit Project dialog sends the Parent with every save, and a deleted
	// parent project stays in parent_project_id, which has no foreign key. So
	// a Parent that does not change is not looked up, or such a project could
	// never be saved again.
	const changed = (key: "goalId" | "parentProjectId") =>
		updates[key] === current[key] ? null : updates[key];
	await assertProjectParentOwned(
		{
			goalId: changed("goalId"),
			parentProjectId: changed("parentProjectId"),
		},
		actorId,
	);

	if (Object.keys(dbUpdates).length > 0) {
		const result = await getDb()
			.update(projects)
			.set(dbUpdates)
			.where(and(eq(projects.id, id), eq(projects.userId, actorId)))
			.returning({ name: projects.name });
		if (!result[0]) throw new ProjectNotFoundError();

		logAction({
			entityId: id,
			entityType: "project",
			actorId: actorId,
			actorType: actorType,
			actionType: "update",
			changes: updates,
			metadata: { name: result[0].name, tokenName },
			userId: actorId,
		});
	}
}

// --- Goals ---

export async function readGoals(userId: string): Promise<Goal[]> {
	const dbGoals = await getDb()
		.select()
		.from(goals)
		.where(eq(goals.userId, userId))
		.orderBy(goals.priority);
	return dbGoals.map((g) => ({
		id: g.id,
		name: g.name,
		description: g.description || undefined,
		priority: g.priority,
		dueDate: g.due_date || undefined,
		color: g.color,
		createdAt: g.createdAt,
		updatedAt: g.updatedAt,
	}));
}

export async function createGoal(
	goal: Goal,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	await getDb().insert(goals).values({
		id: goal.id,
		name: goal.name,
		description: goal.description,
		priority: goal.priority,
		due_date: goal.dueDate,
		color: goal.color,
		userId: userId,
		createdAt: goal.createdAt,
		updatedAt: goal.updatedAt,
	});

	logAction({
		entityId: goal.id,
		entityType: "goal",
		actorId: userId,
		actorType: actorType,
		actionType: "create",
		changes: { name: goal.name },
		metadata: { name: goal.name, tokenName },
		userId: userId,
	});
}

export async function updateGoal(
	id: string,
	updates: Partial<Goal>,
	actorId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	const dbUpdates: any = {};
	if (updates.name !== undefined) dbUpdates.name = updates.name;
	if (updates.description !== undefined)
		dbUpdates.description = updates.description;
	if (updates.priority !== undefined) dbUpdates.priority = updates.priority;
	if (updates.dueDate !== undefined) dbUpdates.due_date = updates.dueDate;
	if (updates.color !== undefined) dbUpdates.color = updates.color;
	if (updates.updatedAt !== undefined) dbUpdates.updatedAt = updates.updatedAt;

	if (Object.keys(dbUpdates).length > 0) {
		const result = await getDb()
			.update(goals)
			.set(dbUpdates)
			.where(and(eq(goals.id, id), eq(goals.userId, actorId)))
			.returning({ name: goals.name });
		if (!result[0]) throw new GoalNotFoundError();

		logAction({
			entityId: id,
			entityType: "goal",
			actorId: actorId,
			actorType: actorType,
			actionType: "update",
			changes: updates,
			metadata: { name: result[0].name, tokenName },
			userId: actorId,
		});
	} else if (!(await isOwned(goals, id, actorId))) {
		throw new GoalNotFoundError();
	}
}

export async function deleteGoal(
	id: string,
	actorId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	const result = await getDb()
		.delete(goals)
		.where(and(eq(goals.id, id), eq(goals.userId, actorId)))
		.returning({ name: goals.name });
	if (!result[0]) throw new GoalNotFoundError();

	logAction({
		entityId: id,
		entityType: "goal",
		actorId: actorId,
		actorType: actorType,
		actionType: "delete",
		metadata: { name: result[0].name, tokenName },
		userId: actorId,
	});
}

// --- Milestones ---

export async function readMilestones(userId: string): Promise<Milestone[]> {
	const dbMilestones = await getDb()
		.select()
		.from(milestones)
		.where(eq(milestones.userId, userId))
		.orderBy(asc(milestones.target_date), desc(milestones.createdAt));

	return dbMilestones.map(mapDbMilestone);
}

// With links, the Milestone write and its links are one transaction: a rejected
// link leaves no half-made Milestone. Without, it is the plain write, no
// transaction (MCP sends no links unless the agent gives goalIds or projectIds).
async function withLinks<T>(
	milestoneId: string,
	userId: string,
	links: MilestoneLinksUpdate | undefined,
	write: (db: DbOrTx) => PromiseLike<T>,
): Promise<T> {
	if (!links) return write(getDb());
	return getDb().transaction(async (tx) => {
		const result = await write(tx);
		await replaceMilestoneLinks(tx, milestoneId, links, userId);
		return result;
	});
}

export async function createMilestone(
	milestone: Milestone,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
	links?: MilestoneLinksUpdate,
): Promise<void> {
	await withLinks(milestone.id, userId, links, (db) =>
		db.insert(milestones).values({
			id: milestone.id,
			title: milestone.title,
			description: milestone.description,
			target_date: milestone.targetDate,
			userId,
			createdAt: milestone.createdAt,
			updatedAt: milestone.updatedAt,
		}),
	);

	logAction({
		entityId: milestone.id,
		entityType: "milestone",
		actorId: userId,
		actorType,
		actionType: "create",
		changes: { title: milestone.title, ...links },
		metadata: { title: milestone.title, tokenName },
		userId,
	});
}

export async function updateMilestone(
	id: string,
	updates: Partial<Milestone>,
	actorId: string,
	actorType: ActorType = "user",
	tokenName?: string,
	links?: MilestoneLinksUpdate,
): Promise<void> {
	const dbUpdates: Record<string, unknown> = {};
	if (updates.title !== undefined) dbUpdates.title = updates.title;
	if (updates.description !== undefined)
		dbUpdates.description = updates.description;
	if (updates.targetDate !== undefined)
		dbUpdates.target_date = updates.targetDate;
	if (updates.updatedAt !== undefined) dbUpdates.updatedAt = updates.updatedAt;

	// A links-only update still changes the Milestone, so it bumps updatedAt.
	if (Object.keys(dbUpdates).length === 0 && !links) {
		if (!(await isOwned(milestones, id, actorId))) {
			throw new MilestoneNotFoundError();
		}
		return;
	}

	if (dbUpdates.updatedAt === undefined) {
		dbUpdates.updatedAt = new Date();
	}

	const result = await withLinks(id, actorId, links, (db) =>
		db
			.update(milestones)
			.set(dbUpdates)
			.where(and(eq(milestones.id, id), eq(milestones.userId, actorId)))
			.returning({ title: milestones.title }),
	);
	if (!result[0]) throw new MilestoneNotFoundError();

	logAction({
		entityId: id,
		entityType: "milestone",
		actorId,
		actorType,
		actionType: "update",
		changes: { ...updates, ...links },
		metadata: { title: result[0].title, tokenName },
		userId: actorId,
	});
}

export async function deleteMilestone(
	id: string,
	actorId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	const result = await getDb()
		.delete(milestones)
		.where(and(eq(milestones.id, id), eq(milestones.userId, actorId)))
		.returning({ title: milestones.title });
	if (!result[0]) throw new MilestoneNotFoundError();

	logAction({
		entityId: id,
		entityType: "milestone",
		actorId,
		actorType,
		actionType: "delete",
		metadata: { title: result[0].title, tokenName },
		userId: actorId,
	});
}

// --- Tasks ---

/** The task does not exist or belongs to another user: the caller cannot tell which. */
export class TaskNotFoundError extends Error {
	constructor() {
		super("Task not found");
		this.name = "TaskNotFoundError";
	}
}

export async function getTaskById(id: string): Promise<Task | undefined> {
	const result = await getDb().select().from(tasks).where(eq(tasks.id, id));

	if (!result[0]) return undefined;

	return mapDbTask(result[0]);
}

export async function getTaskByIdForUser(
	id: string,
	userId: string,
): Promise<Task | undefined> {
	const result = await getDb()
		.select()
		.from(tasks)
		.where(and(eq(tasks.id, id), eq(tasks.userId, userId)));

	if (!result[0]) return undefined;

	// Fetch comments for this task
	const dbComments = await getDb()
		.select()
		.from(comments)
		.where(eq(comments.task_id, id));

	return mapDbTask(result[0], groupCommentsByTaskId(dbComments)[id] || []);
}

// --- Advanced Search ---

export interface TaskFilters {
	priority?: ("p1" | "p2" | "p3" | "p4")[];
	// "all" means every stored status, archived included. Omitted = Default listing.
	status?:
		| "all"
		| ("todo" | "in_progress" | "review" | "done" | "cold" | "archived")[];
	projectId?: string;
	parentId?: string | null; // UUID or null for top-level
	dueDateStr?: string; // "today", "overdue", "upcoming", or ISO date
	planDateStr?: string; // "today", "overdue", "upcoming", or ISO date
	search?: string; // title/description search
	lastActionType?: ActionType[]; // action type filter
	limit?: number; // max results to return
	offset?: number; // rows to skip
	// "count" returns commentCount per task instead of the comment bodies.
	comments?: "full" | "count";
}

function buildTaskConditions(userId: string, filters: TaskFilters) {
	const conditions = [eq(tasks.userId, userId)];

	// 1. Priority (Array)
	if (filters.priority && filters.priority.length > 0) {
		conditions.push(inArray(tasks.priority, filters.priority));
	}

	// 2. Status (Array)
	if (filters.status === "all") {
		// No status condition: every stored status is returned.
	} else if (filters.status && filters.status.length > 0) {
		conditions.push(inArray(tasks.status, filters.status));

		// If they explicitly ask for active statuses but NOT "done",
		// also exclude done tasks
		if (!filters.status.includes("done")) {
			conditions.push(ne(tasks.status, "done"));
		}
	} else {
		// Default behavior: exclude 'cold' and 'archived' tasks from generic searches
		conditions.push(notInArray(tasks.status, ["cold", "archived"]));
	}

	// 3. Project
	if (filters.projectId) {
		if (filters.projectId === "inbox") {
			conditions.push(isNull(tasks.project_id));
		} else {
			conditions.push(eq(tasks.project_id, filters.projectId));
		}
	}

	// 4. Parent Task
	if (filters.parentId !== undefined) {
		if (filters.parentId === null) {
			conditions.push(isNull(tasks.parent_id));
		} else {
			conditions.push(eq(tasks.parent_id, filters.parentId));
		}
	}

	// 5. Text Search (title or description)
	if (filters.search) {
		const searchLower = `%${filters.search.toLowerCase()}%`;
		conditions.push(
			or(
				ilike(tasks.title, searchLower),
				ilike(tasks.description, searchLower),
			)!,
		);
	}

	// 6. Due Date Logic
	if (filters.dueDateStr) {
		const todayStart = new Date();
		todayStart.setHours(0, 0, 0, 0);
		const todayEnd = new Date();
		todayEnd.setHours(23, 59, 59, 999);

		if (filters.dueDateStr === "today") {
			conditions.push(
				and(gte(tasks.due_date, todayStart), lte(tasks.due_date, todayEnd))!,
			);
		} else if (filters.dueDateStr === "overdue") {
			conditions.push(
				and(lt(tasks.due_date, todayStart), ne(tasks.status, "done"))!,
			);
		} else if (filters.dueDateStr === "upcoming") {
			conditions.push(gt(tasks.due_date, todayEnd));
		} else {
			// Try specific ISO date match (exact day)
			const specificDate = new Date(filters.dueDateStr);
			if (!Number.isNaN(specificDate.getTime())) {
				const start = new Date(specificDate);
				start.setHours(0, 0, 0, 0);
				const end = new Date(specificDate);
				end.setHours(23, 59, 59, 999);
				conditions.push(
					and(gte(tasks.due_date, start), lte(tasks.due_date, end))!,
				);
			}
		}
	}

	// 7. Plan Date Logic
	if (filters.planDateStr) {
		const todayStart = new Date();
		todayStart.setHours(0, 0, 0, 0);
		const todayEnd = new Date();
		todayEnd.setHours(23, 59, 59, 999);

		if (filters.planDateStr === "today") {
			conditions.push(
				and(gte(tasks.plan_date, todayStart), lte(tasks.plan_date, todayEnd))!,
			);
		} else if (filters.planDateStr === "overdue") {
			conditions.push(
				and(lt(tasks.plan_date, todayStart), ne(tasks.status, "done"))!,
			);
		} else if (filters.planDateStr === "upcoming") {
			conditions.push(gt(tasks.plan_date, todayEnd));
		} else {
			// Try specific ISO date match (exact day)
			const specificDate = new Date(filters.planDateStr);
			if (!Number.isNaN(specificDate.getTime())) {
				const start = new Date(specificDate);
				start.setHours(0, 0, 0, 0);
				const end = new Date(specificDate);
				end.setHours(23, 59, 59, 999);
				conditions.push(
					and(gte(tasks.plan_date, start), lte(tasks.plan_date, end))!,
				);
			}
		}
	}

	// 8. Last Action Logic
	if (filters.lastActionType && filters.lastActionType.length > 0) {
		const actionTypesList = sql.join(
			filters.lastActionType.map((t) => sql`${t}`),
			sql`, `,
		);
		const latestActionSubquery = sql`
      SELECT a.entity_id 
      FROM actions a
      WHERE a.entity_type = 'task'
      AND a.created_at = (
        SELECT MAX(created_at) FROM actions a2 WHERE a2.entity_id = a.entity_id AND a2.entity_type = 'task'
      )
      AND a.action_type IN (${actionTypesList})
    `;

		conditions.push(inArray(tasks.id, latestActionSubquery));
	}

	return conditions;
}

export async function searchTasks(
	userId: string,
	filters: TaskFilters,
): Promise<Task[]> {
	const conditions = buildTaskConditions(userId, filters);

	// Execute Query. id is the final sort key so pages never overlap or skip.
	const dbTasks = await getDb()
		.select()
		.from(tasks)
		.where(and(...conditions))
		.orderBy(tasks.priority, desc(tasks.created_at), tasks.id)
		.offset(filters.offset ?? 0)
		.limit(filters.limit ? filters.limit : 100);

	const taskIds = dbTasks.map((t) => t.id);

	if (filters.comments === "count") {
		const counts =
			taskIds.length > 0
				? await getDb()
						.select({ taskId: comments.task_id, count: count() })
						.from(comments)
						.where(inArray(comments.task_id, taskIds))
						.groupBy(comments.task_id)
				: [];
		const countByTaskId = new Map(
			counts.map((c) => [c.taskId, Number(c.count)]),
		);
		return dbTasks.map((t) => {
			const { comments: _omit, ...rest } = mapDbTask(t);
			return { ...rest, commentCount: countByTaskId.get(t.id) ?? 0 };
		});
	}

	// Fetch comments scoped to matched tasks only
	const dbComments =
		taskIds.length > 0
			? await getDb()
					.select()
					.from(comments)
					.where(inArray(comments.task_id, taskIds))
			: [];
	const commentsByTaskId = groupCommentsByTaskId(dbComments);

	return dbTasks.map((t) => mapDbTask(t, commentsByTaskId[t.id] || []));
}

/** A page of matches plus the total number of matches, ignoring limit and offset. */
export async function searchTasksPage(
	userId: string,
	filters: TaskFilters,
): Promise<{ tasks: Task[]; total: number }> {
	const conditions = buildTaskConditions(userId, filters);
	const [tasksPage, totalRows] = await Promise.all([
		searchTasks(userId, filters),
		getDb()
			.select({ count: count() })
			.from(tasks)
			.where(and(...conditions)),
	]);
	return { tasks: tasksPage, total: Number(totalRows[0]?.count ?? 0) };
}

export async function readTasks(userId: string): Promise<Task[]> {
	// Fetch tasks belonging to the user
	const dbTasks = await getDb()
		.select()
		.from(tasks)
		.where(
			and(
				eq(tasks.userId, userId),
				notInArray(tasks.status, ["cold", "archived"]),
			),
		)
		.orderBy(tasks.priority, desc(tasks.created_at));

	// Fetch comments scoped to the user's tasks
	const taskIds = dbTasks.map((t) => t.id);
	const dbComments =
		taskIds.length > 0
			? await getDb()
					.select()
					.from(comments)
					.where(inArray(comments.task_id, taskIds))
			: [];
	const commentsByTaskId = groupCommentsByTaskId(dbComments);

	return dbTasks.map((t) => mapDbTask(t, commentsByTaskId[t.id] || []));
}

export async function getBacklogTasks(userId: string): Promise<Task[]> {
	const dbTasks = await getDb()
		.select()
		.from(tasks)
		.where(and(eq(tasks.userId, userId), eq(tasks.status, "cold")))
		.orderBy(desc(tasks.created_at));

	const taskIds = dbTasks.map((t) => t.id);
	const dbComments =
		taskIds.length > 0
			? await getDb()
					.select()
					.from(comments)
					.where(inArray(comments.task_id, taskIds))
			: [];
	const commentsByTaskId = groupCommentsByTaskId(dbComments);

	return dbTasks.map((t) => mapDbTask(t, commentsByTaskId[t.id] || []));
}

export async function getCompletedTasks(userId: string): Promise<Task[]> {
	const dbTasks = await getDb()
		.select()
		.from(tasks)
		.where(and(eq(tasks.userId, userId), eq(tasks.status, "done")))
		.orderBy(desc(tasks.completed_at), desc(tasks.created_at));

	const taskIds = dbTasks.map((t) => t.id);
	const dbComments =
		taskIds.length > 0
			? await getDb()
					.select()
					.from(comments)
					.where(inArray(comments.task_id, taskIds))
			: [];
	const commentsByTaskId = groupCommentsByTaskId(dbComments);

	return dbTasks.map((t) => mapDbTask(t, commentsByTaskId[t.id] || []));
}

export async function createTask(
	task: Task,
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	await assertTaskReferencesOwned([task], userId);

	await getDb()
		.insert(tasks)
		.values({
			id: task.id,
			title: task.title,
			description: task.description || null,
			status: task.status,
			priority: task.priority,
			project_id: task.projectId || null,
			parent_id: task.parentId || null,
			due_date: task.dueDate,
			plan_date: task.planDate,
			completed_at: task.completedAt,
			order_num: task.orderNum ?? 0,
			created_at: task.createdAt,
			updated_at: task.updatedAt,
			userId: userId,
		});

	if (task.comments && task.comments.length > 0) {
		for (const c of task.comments) {
			await createComment(task.id, c, userId);
		}
	}

	logAction({
		entityId: task.id,
		entityType: "task",
		actorId: userId,
		actorType: actorType,
		actionType: "create",
		changes: { title: task.title },
		metadata: { title: task.title, tokenName },
		userId: userId,
	});
}

export async function createTasksBulk(
	tasksList: Task[],
	userId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	if (tasksList.length === 0) return;

	// A parent made in this same call is the user's by definition.
	const newIds = new Set(tasksList.map((task) => task.id));
	await assertTaskReferencesOwned(
		tasksList.map(({ projectId, parentId }) => ({
			projectId,
			parentId: parentId && newIds.has(parentId) ? null : parentId,
		})),
		userId,
	);

	const values = tasksList.map((task) => ({
		id: task.id,
		title: task.title,
		description: task.description || null,
		status: task.status,
		priority: task.priority,
		project_id: task.projectId || null,
		parent_id: task.parentId || null,
		due_date: task.dueDate,
		plan_date: task.planDate,
		order_num: task.orderNum ?? 0,
		created_at: task.createdAt,
		updated_at: task.updatedAt,
		userId: userId,
	}));

	await getDb().transaction(async (tx) => {
		await tx.insert(tasks).values(values);

		const allComments = tasksList.flatMap((task) =>
			(task.comments || []).map((c) => ({
				id: c.id,
				content: c.content,
				posted_at: c.postedAt,
				task_id: task.id,
				userId: userId,
				actorType: actorType as "user" | "agent" | "system",
			})),
		);

		if (allComments.length > 0) {
			await tx.insert(comments).values(allComments);
		}
	});

	// Bulk log action
	const projectIds = [
		...new Set(tasksList.map((t) => t.projectId).filter(Boolean)),
	];
	const targetEntityId = projectIds[0] || tasksList[0].id;
	const targetEntityType = projectIds.length > 0 ? "project" : "task";

	logAction({
		entityId: targetEntityId,
		entityType: targetEntityType,
		actorId: userId,
		actorType: actorType,
		actionType: "update",
		changes: { tasks: `Bulk created ${tasksList.length} tasks` },
		metadata: {
			tokenName,
			message: `Created roadmap with ${tasksList.length} tasks`,
		},
		userId: userId,
	});
}

export async function updateTask(
	id: string,
	updates: Partial<Task>,
	actorId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	const currentTask = await getDb()
		.select({
			title: tasks.title,
			status: tasks.status,
			completedAt: tasks.completed_at,
		})
		.from(tasks)
		.where(and(eq(tasks.id, id), eq(tasks.userId, actorId)));

	if (!currentTask[0]) throw new TaskNotFoundError();
	await assertTaskReferencesOwned([updates], actorId);

	// Map partial Task to partial DB Task
	const dbUpdates: any = {};
	if (updates.title !== undefined) dbUpdates.title = updates.title;
	if (updates.description !== undefined)
		dbUpdates.description = updates.description;
	if (updates.status !== undefined) dbUpdates.status = updates.status;
	if (updates.priority !== undefined) dbUpdates.priority = updates.priority;
	if (updates.projectId !== undefined) dbUpdates.project_id = updates.projectId;
	if (updates.parentId !== undefined) dbUpdates.parent_id = updates.parentId;
	if (updates.dueDate !== undefined) dbUpdates.due_date = updates.dueDate;
	if (updates.planDate !== undefined) dbUpdates.plan_date = updates.planDate;
	if (updates.completedAt !== undefined)
		dbUpdates.completed_at = updates.completedAt;
	if (updates.orderNum !== undefined) dbUpdates.order_num = updates.orderNum;

	const previousStatus = currentTask[0].status;
	if (updates.status !== undefined) {
		if (previousStatus !== "done" && updates.status === "done") {
			dbUpdates.completed_at = updates.completedAt ?? new Date();
		} else if (previousStatus === "done" && updates.status !== "done") {
			dbUpdates.completed_at = null;
		}
	}

	if (Object.keys(dbUpdates).length > 0) {
		dbUpdates.updated_at = updates.updatedAt ?? new Date();

		const result = await getDb()
			.update(tasks)
			.set(dbUpdates)
			.where(and(eq(tasks.id, id), eq(tasks.userId, actorId)))
			.returning({ title: tasks.title });

		let actionType: ActionType = "update";
		if (previousStatus !== "done" && updates.status === "done") {
			actionType = "complete";
		} else if (previousStatus === "done" && updates.status !== "done") {
			actionType = "uncomplete";
		}

		logAction({
			entityId: id,
			entityType: "task",
			actorId: actorId,
			actorType: actorType,
			actionType: actionType,
			changes: updates,
			metadata: { title: result[0]?.title ?? currentTask[0].title, tokenName },
			userId: actorId,
		});
	}
}

/**
 * Deleting a task cascades to its subtasks, whoever owns them. This makes
 * another user's subtask of any task that is about to go a top-level task, so
 * that it stays. `doomed` picks the actor's tasks the caller will delete; the
 * actor's own subtasks go with them, so theirs are searched too.
 */
async function detachOtherUsersSubtasks(
	tx: DbOrTx,
	doomed: SQL,
	actorId: string,
): Promise<void> {
	await tx
		.update(tasks)
		.set({ parent_id: null, updated_at: new Date() })
		.where(
			and(
				sql`${tasks.userId} is distinct from ${actorId}`,
				// union, not union all: it ends even if Parents form a loop.
				sql`${tasks.parent_id} in (
					with recursive doomed(id) as (
						select ${tasks.id} from ${tasks}
						where ${doomed} and ${tasks.userId} = ${actorId}
						union
						select ${tasks.id} from ${tasks}
						join doomed on ${tasks.parent_id} = doomed.id
						where ${tasks.userId} = ${actorId}
					)
					select id from doomed
				)`,
			),
		);
}

export async function deleteTask(
	id: string,
	actorId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	const own = and(eq(tasks.id, id), eq(tasks.userId, actorId));
	const title = await getDb().transaction(async (tx) => {
		const [task] = await tx
			.select({ title: tasks.title })
			.from(tasks)
			.where(own);
		if (!task) throw new TaskNotFoundError();

		await detachOtherUsersSubtasks(tx, eq(tasks.id, id), actorId);
		await tx.delete(tasks).where(own);
		return task.title;
	});

	logAction({
		entityId: id,
		entityType: "task",
		actorId: actorId,
		actorType: actorType,
		actionType: "delete",
		metadata: { title, tokenName },
		userId: actorId,
	});
}

// --- API Tokens ---

export async function listApiTokens(
	userId: string,
): Promise<Array<{ id: string; name: string; createdAt: Date }>> {
	const tokens = await getDb()
		.select({
			id: apiTokens.id,
			name: apiTokens.name,
			createdAt: apiTokens.createdAt,
		})
		.from(apiTokens)
		.where(eq(apiTokens.userId, userId))
		.orderBy(desc(apiTokens.createdAt));

	return tokens;
}

export async function createApiToken(
	userId: string,
	name: string,
): Promise<{ id: string; name: string; token: string; createdAt: Date }> {
	const { hashToken, generateApiToken } = await import("./crypto");
	const newToken = generateApiToken();
	const tokenHash = hashToken(newToken);

	const result = await getDb()
		.insert(apiTokens)
		.values({
			id: crypto.randomUUID(),
			token: tokenHash,
			userId: userId,
			name: name,
			createdAt: new Date(),
		})
		.returning({
			id: apiTokens.id,
			name: apiTokens.name,
			token: apiTokens.token,
			createdAt: apiTokens.createdAt,
		});

	return { ...result[0], token: newToken };
}

export async function deleteApiToken(
	id: string,
	userId: string,
): Promise<void> {
	await getDb()
		.delete(apiTokens)
		.where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId)));
}

// --- Comments ---

export async function createComment(
	taskId: string,
	comment: Comment,
	userId?: string,
	actorType?: "user" | "agent" | "system",
): Promise<void> {
	await getDb()
		.insert(comments)
		.values({
			id: comment.id,
			content: comment.content,
			posted_at: comment.postedAt,
			task_id: taskId,
			userId: userId || comment.userId,
			actorType: actorType || comment.actorType,
		});
}

/** The task is the actor's, and it has no comment with this id. */
export class CommentNotFoundError extends Error {
	constructor() {
		super("Comment not found");
		this.name = "CommentNotFoundError";
	}
}

// A comment carries its author's user id, not the task owner's, so a query on
// comments alone cannot tell whether the actor may act on the task.
async function getOwnTaskTitle(
	taskId: string,
	actorId: string,
): Promise<string> {
	const [task] = await getDb()
		.select({ title: tasks.title })
		.from(tasks)
		.where(and(eq(tasks.id, taskId), eq(tasks.userId, actorId)));
	if (!task) throw new TaskNotFoundError();
	return task.title;
}

/** The task's owner may remove any comment on it, whoever wrote the comment. */
export async function deleteComment(
	taskId: string,
	commentId: string,
	actorId: string,
): Promise<void> {
	await getOwnTaskTitle(taskId, actorId);

	const deleted = await getDb()
		.delete(comments)
		.where(and(eq(comments.id, commentId), eq(comments.task_id, taskId)))
		.returning({ id: comments.id });
	if (!deleted.length) throw new CommentNotFoundError();
}

/**
 * Adds the comments the task does not have yet. A stored comment missing from
 * `newComments` stays: the sender may not have seen it. `deleteComment`
 * removes one.
 */
export async function addNewComments(
	taskId: string,
	newComments: Comment[],
	actorId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	const title = await getOwnTaskTitle(taskId, actorId);

	const existingDbComments = await getDb()
		.select()
		.from(comments)
		.where(eq(comments.task_id, taskId));
	const existingIds = new Set(existingDbComments.map((c) => c.id));
	const toAdd = newComments.filter((c) => !existingIds.has(c.id));

	for (const c of toAdd) {
		await createComment(taskId, c, actorId, actorType);

		logAction({
			entityId: taskId,
			entityType: "task",
			actorId: actorId,
			actorType: actorType,
			actionType: "update",
			changes: { comments: "added" },
			metadata: { commentId: c.id, title, tokenName },
			userId: actorId,
		});
	}
}

// --- Project Deletion ---

export async function deleteProject(
	id: string,
	actorId: string,
	actorType: ActorType = "user",
	tokenName?: string,
): Promise<void> {
	const project = await getDb()
		.select({ id: projects.id })
		.from(projects)
		.where(and(eq(projects.id, id), eq(projects.userId, actorId)))
		.limit(1);

	if (!project.length) throw new ProjectNotFoundError();

	await getDb().transaction(async (tx) => {
		// A task in this project can belong to another user, and deleting the
		// project would cascade to it: it moves to its owner's inbox instead.
		await detachOtherUsersSubtasks(tx, eq(tasks.project_id, id), actorId);
		await tx
			.update(tasks)
			.set({ project_id: null, updated_at: new Date() })
			.where(
				and(
					eq(tasks.project_id, id),
					sql`${tasks.userId} is distinct from ${actorId}`,
				),
			);
		await tx
			.delete(tasks)
			.where(and(eq(tasks.project_id, id), eq(tasks.userId, actorId)));
		const result = await tx
			.delete(projects)
			.where(and(eq(projects.id, id), eq(projects.userId, actorId)))
			.returning({ name: projects.name });

		logAction({
			entityId: id,
			entityType: "project",
			actorId: actorId,
			actorType: actorType,
			actionType: "delete",
			metadata: { name: result[0]?.name, tokenName },
			userId: actorId,
		});
	});
}

// --- Project Stats ---

export async function getWorkingProjectStats(
	userId: string,
): Promise<ProjectStat[]> {
	return getWorkingProjectStatsByKind(userId);
}

export async function getWorkingActionableProjectStats(
	userId: string,
): Promise<ProjectStat[]> {
	return getWorkingProjectStatsByKind(userId, "project");
}

async function getWorkingProjectStatsByKind(
	userId: string,
	kind?: Project["kind"],
): Promise<ProjectStat[]> {
	const filters = [eq(projects.userId, userId), eq(projects.status, "working")];
	if (kind) {
		filters.push(eq(projects.kind, kind));
	}

	const result = await getDb()
		.select({
			projectId: projects.id,
			name: projects.name,
			color: projects.color,
			priority: projects.priority,
			doneCount: sql`COUNT(CASE WHEN ${tasks.status} = 'done' THEN 1 END)`,
			inProgressCount: sql`COUNT(CASE WHEN ${tasks.status} IN ('in_progress', 'review', 'todo') THEN 1 END)`,
			backlogCount: sql`COUNT(CASE WHEN ${tasks.status} = 'cold' THEN 1 END)`,
		})
		.from(projects)
		.leftJoin(tasks, eq(tasks.project_id, projects.id))
		.where(and(...filters))
		.groupBy(projects.id)
		.orderBy(projects.priority);

	return result.map((row) => ({
		projectId: row.projectId,
		name: row.name,
		color: row.color,
		priority: row.priority,
		doneCount: Number(row.doneCount) || 0,
		inProgressCount: Number(row.inProgressCount) || 0,
		backlogCount: Number(row.backlogCount) || 0,
		totalCount:
			(Number(row.doneCount) || 0) +
			(Number(row.inProgressCount) || 0) +
			(Number(row.backlogCount) || 0),
	}));
}

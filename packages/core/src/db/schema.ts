import { sql } from "drizzle-orm";
import {
	boolean,
	check,
	date,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";

export const user = pgTable("user", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	email: text("email").notNull().unique(),
	emailVerified: boolean("email_verified").notNull(),
	image: text("image"),
	createdAt: timestamp("created_at").notNull(),
	updatedAt: timestamp("updated_at").notNull(),
});

export const session = pgTable("session", {
	id: text("id").primaryKey(),
	expiresAt: timestamp("expires_at").notNull(),
	token: text("token").notNull().unique(),
	createdAt: timestamp("created_at").notNull(),
	updatedAt: timestamp("updated_at").notNull(),
	ipAddress: text("ip_address"),
	userAgent: text("user_agent"),
	userId: text("user_id")
		.notNull()
		.references(() => user.id),
});

export const account = pgTable("account", {
	id: text("id").primaryKey(),
	accountId: text("account_id").notNull(),
	providerId: text("provider_id").notNull(),
	userId: text("user_id")
		.notNull()
		.references(() => user.id),
	accessToken: text("access_token"),
	refreshToken: text("refresh_token"),
	idToken: text("id_token"),
	accessTokenExpiresAt: timestamp("access_token_expires_at"),
	refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
	scope: text("scope"),
	password: text("password"),
	createdAt: timestamp("created_at").notNull(),
	updatedAt: timestamp("updated_at").notNull(),
});

export const verification = pgTable("verification", {
	id: text("id").primaryKey(),
	identifier: text("identifier").notNull(),
	value: text("value").notNull(),
	expiresAt: timestamp("expires_at").notNull(),
	createdAt: timestamp("created_at"),
	updatedAt: timestamp("updated_at"),
});

// --- Enums ---

export const priorityEnum = pgEnum("priority", ["p1", "p2", "p3", "p4"]);

export const taskStatusEnum = pgEnum("task_status", [
	"todo",
	"in_progress",
	"review",
	"done",
	"cold",
	"archived",
]);

export const projectStatusEnum = pgEnum("project_status", [
	"working",
	"archived",
	"complete",
	"frozen",
]);

export const habitStatusEnum = pgEnum("habit_status", [
	"working",
	"frozen",
	"archived",
]);

export const projectKindEnum = pgEnum("project_kind", ["project", "group"]);

export const actionTypeEnum = pgEnum("action_type", [
	"create",
	"update",
	"delete",
	"complete",
	"uncomplete",
	"reviewed",
	"groomed",
	"processed",
	"pending",
	"check_in",
	"undo_check_in",
]);

export const entityTypeEnum = pgEnum("entity_type", [
	"task",
	"project",
	"goal",
	"milestone",
	"habit",
	"vacation",
]);

export const actorTypeEnum = pgEnum("actor_type", ["user", "agent", "system"]);

// --- Core Entities ---

export const goals = pgTable(
	"goals",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		description: text("description"),
		priority: priorityEnum("priority").notNull(),
		due_date: timestamp("due_date"),
		color: text("color").notNull(),
		userId: text("user_id").references(() => user.id),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [index("goals_user_id_idx").on(table.userId)],
);

export const projects = pgTable(
	"projects",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		color: text("color").notNull(),
		kind: projectKindEnum("kind").default("project").notNull(),
		priority: priorityEnum("priority").notNull().default("p4"),
		description: text("description"),
		isFavorite: boolean("is_favorite").default(false).notNull(),
		status: projectStatusEnum("status").default("working").notNull(),
		goalId: text("goal_id").references(() => goals.id, {
			onDelete: "set null",
		}),
		parentProjectId: text("parent_project_id"),
		view_type: text("view_type").default("list").notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
		userId: text("user_id").references(() => user.id),
	},
	(table) => [index("projects_user_id_idx").on(table.userId)],
);

export const habits = pgTable(
	"habits",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		title: text("title").notNull(),
		description: text("description"),
		emoji: text("emoji").notNull(),
		status: habitStatusEnum("status").default("working").notNull(),
		goalId: text("goal_id").references(() => goals.id, {
			onDelete: "set null",
		}),
		orderNum: integer("order_num").default(0).notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		index("habits_user_id_order_num_idx").on(table.userId, table.orderNum),
	],
);

// Dates are the user's local calendar dates (YYYY-MM-DD), sent by the client.
// A NULL end_date means the Habit is still Frozen. See ADR 0006.
export const habitFreezePeriods = pgTable(
	"habit_freeze_periods",
	{
		id: text("id").primaryKey(),
		habitId: text("habit_id")
			.notNull()
			.references(() => habits.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		startDate: date("start_date", { mode: "string" }).notNull(),
		endDate: date("end_date", { mode: "string" }),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		index("habit_freeze_periods_habit_id_start_date_idx").on(
			table.habitId,
			table.startDate,
		),
		uniqueIndex("habit_freeze_periods_one_open_idx")
			.on(table.habitId)
			.where(sql`${table.endDate} is null`),
		check(
			"habit_freeze_periods_dates_check",
			sql`${table.endDate} is null or ${table.endDate} >= ${table.startDate}`,
		),
	],
);

// One date range for every Habit of the user, in local calendar dates
// (YYYY-MM-DD). Streaks skip its days. It is not tied to a Habit and never
// changes a Habit's status. Overlaps are refused in core (no overlap
// constraint here). See ADR 0009.
export const vacations = pgTable(
	"vacations",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		title: text("title"),
		startDate: date("start_date", { mode: "string" }).notNull(),
		endDate: date("end_date", { mode: "string" }).notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		index("vacations_user_id_start_date_idx").on(table.userId, table.startDate),
		check("vacations_dates_check", sql`${table.endDate} >= ${table.startDate}`),
	],
);

// One row per Habit per local date (YYYY-MM-DD, sent by the client). The unique
// index is what guarantees at most one Check-in per Habit per date.
export const habitCheckIns = pgTable(
	"habit_check_ins",
	{
		id: text("id").primaryKey(),
		habitId: text("habit_id")
			.notNull()
			.references(() => habits.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		date: date("date", { mode: "string" }).notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		uniqueIndex("habit_check_ins_habit_id_date_idx").on(
			table.habitId,
			table.date,
		),
		index("habit_check_ins_user_id_idx").on(table.userId),
	],
);

export const tasks = pgTable(
	"tasks",
	{
		id: text("id").primaryKey(),
		title: text("title").notNull(),
		description: text("description"),
		status: taskStatusEnum("status").default("todo").notNull(),
		priority: priorityEnum("priority").notNull(),
		due_date: timestamp("due_date"),
		plan_date: timestamp("plan_date"),
		completed_at: timestamp("completed_at"),
		project_id: text("project_id").references(() => projects.id, {
			onDelete: "cascade",
		}),
		userId: text("user_id").references(() => user.id),
		created_at: timestamp("created_at").defaultNow().notNull(),
		updated_at: timestamp("updated_at").defaultNow().notNull(),
		parent_id: text("parent_id").references((): any => tasks.id, {
			onDelete: "cascade",
		}),
		order_num: integer("order_num").default(0).notNull(),
	},
	(table) => [
		index("tasks_user_id_project_id_idx").on(table.userId, table.project_id),
		index("tasks_user_id_priority_created_at_idx").on(
			table.userId,
			table.priority,
			table.created_at,
		),
		index("tasks_user_id_due_date_idx").on(table.userId, table.due_date),
		index("tasks_user_id_status_idx").on(table.userId, table.status),
	],
);

export const comments = pgTable(
	"comments",
	{
		id: text("id").primaryKey(),
		content: text("content").notNull(),
		posted_at: timestamp("posted_at").defaultNow().notNull(),
		task_id: text("task_id")
			.references(() => tasks.id, { onDelete: "cascade" })
			.notNull(),
		userId: text("user_id").references(() => user.id),
		actorType: actorTypeEnum("actor_type").default("user"),
	},
	(table) => [
		index("comments_task_id_idx").on(table.task_id),
		index("comments_user_id_idx").on(table.userId),
	],
);

export const milestones = pgTable(
	"milestones",
	{
		id: text("id").primaryKey(),
		title: text("title").notNull(),
		description: text("description"),
		target_date: timestamp("target_date").notNull(),
		userId: text("user_id").references(() => user.id),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		index("milestones_user_id_target_date_idx").on(
			table.userId,
			table.target_date,
		),
	],
);

// A Milestone link: one Milestone to one Goal or one Project (Groups are
// Projects). Its own record, separate from Parent. Deleting any of the three
// sides removes only the link rows. Uniqueness is per Milestone, so a Goal or
// Project can link to many Milestones. See ADR 0008.
export const milestoneLinks = pgTable(
	"milestone_links",
	{
		id: text("id").primaryKey(),
		milestoneId: text("milestone_id")
			.notNull()
			.references(() => milestones.id, { onDelete: "cascade" }),
		goalId: text("goal_id").references(() => goals.id, {
			onDelete: "cascade",
		}),
		projectId: text("project_id").references(() => projects.id, {
			onDelete: "cascade",
		}),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		uniqueIndex("milestone_links_milestone_id_goal_id_idx").on(
			table.milestoneId,
			table.goalId,
		),
		uniqueIndex("milestone_links_milestone_id_project_id_idx").on(
			table.milestoneId,
			table.projectId,
		),
		index("milestone_links_user_id_idx").on(table.userId),
		index("milestone_links_goal_id_idx").on(table.goalId),
		index("milestone_links_project_id_idx").on(table.projectId),
		check(
			"milestone_links_one_target_check",
			sql`(${table.goalId} is null) <> (${table.projectId} is null)`,
		),
	],
);

export const apiTokens = pgTable("api_tokens", {
	id: text("id").primaryKey(),
	token: text("token").notNull().unique(),
	userId: text("user_id")
		.references(() => user.id, { onDelete: "cascade" })
		.notNull(),
	name: text("name").notNull().default("Default Token"),
	createdAt: timestamp("created_at").defaultNow().notNull(),
});

// --- Activity Log ---

export const actions = pgTable(
	"actions",
	{
		id: text("id").primaryKey(),
		entityId: text("entity_id").notNull(),
		entityType: entityTypeEnum("entity_type").notNull(),

		actorId: text("actor_id").notNull(),
		actorType: actorTypeEnum("actor_type").notNull().default("user"),

		actionType: actionTypeEnum("action_type").notNull(),

		// JSON object storing NEW values only: { "title": "New Title" }
		changes: jsonb("changes"),

		// Metadata for pure "events"
		metadata: jsonb("metadata"),

		// Optional comment for agentic actions
		comment: text("comment"),

		createdAt: timestamp("created_at").defaultNow().notNull(),

		// Single isRead field.
		// - If Actor=User, this tracks if Agent has read it.
		// - If Actor=Agent, this tracks if User has read it.
		isRead: boolean("is_read").default(false).notNull(),

		// Owner of the entity being acted upon (for user-scoped queries)
		userId: text("user_id").references(() => user.id),
	},
	(table) => [
		index("actions_entity_id_entity_type_created_at_idx").on(
			table.entityId,
			table.entityType,
			table.createdAt,
		),
		index("actions_user_id_is_read_created_at_idx").on(
			table.userId,
			table.isRead,
			table.createdAt,
		),
	],
);

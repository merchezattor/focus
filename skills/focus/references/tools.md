## Tool Reference

### Task Tools

#### `focus_list_tasks`
List and search tasks with server-side filtering. **ALWAYS use filters** — never fetch all.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `priority` | `string[]` | No | Filter by priority: `["p1", "p2", "p3", "p4"]` |
| `status` | `"all"` \| `string[]` | No | `"all"` for every status (archived included), or an array of `todo`, `in_progress`, `review`, `done`, `cold`, `archived` (OR'd; must be non-empty). Omit for the default listing, which hides `cold` and `archived`. |
| `completed` | `boolean` | No | Filter by completion flag |
| `projectId` | `string` | No | Filter to specific project UUID |
| `dueDate` | `string` | No | `"today"`, `"overdue"`, `"upcoming"`, or ISO date |
| `planDate` | `string` | No | Same as dueDate |
| `search` | `string` | No | Case-insensitive text search in title/description |
| `lastActionType` | `string[]` | No | Filter by most recent action: `["create", "update", "reviewed", "groomed", "processed", "pending"]` |
| `limit` | `number` | No | Max results to return (1–100, default: 10) |
| `offset` | `number` | No | Results to skip (default: 0). Continue with it while `page.hasMore` is true |

**Returns**: `{ success: true, data: Task[], page: { total, offset, limit, hasMore } }`. Each task has `commentCount` instead of comment bodies; use `focus_get_task` for comments. `focus_list_inbox` (tasks without a project) takes the same `status`, `limit`, `offset` and returns the same shape.

#### `focus_get_task`
Get a single task by ID. Returns complete Task with comments. Use to verify after create/update or check current state of a known task.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | **Yes** | Task UUID |

**Returns**: `{ success: true, data: Task }` or `{ success: false, error: "Task not found or access denied" }`

#### `focus_create_task`
Create a new task. Returns complete Task with generated ID.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `title` | `string` | **Yes** | 1–200 characters |
| `priority` | `string` | **Yes** | `"p1"`, `"p2"`, `"p3"`, or `"p4"` |
| `description` | `string` | No | Max 1000 characters |
| `projectId` | `string` | No | UUID of project to assign to (optional) |
| `dueDate` | `string` | No | ISO 8601 UTC |
| `planDate` | `string` | No | ISO 8601 UTC |
| `status` | `string` | No | `"todo"`, `"in_progress"`, `"review"`, `"done"`, `"cold"` (default: "cold" → backlog) |
| `orderNum` | `number` | No | Order number for subtask ordering (lower numbers appear first, default: 0) |

**Returns**: `{ success: true, data: Task }`

#### `focus_update_task`
Update existing task by ID. **Partial update** — only include changed fields.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | **Yes** | Task UUID |
| `title` | `string` | No | New title |
| `priority` | `string` | No | New priority |
| `description` | `string` | No | New description |
| `completed` | `boolean` | No | Mark complete/uncomplete |
| `status` | `string` | No | New status: `"todo"`, `"in_progress"`, `"review"`, `"done"`, `"cold"` |
| `projectId` | `string \| null` | No | Move to project, or `null` to unassign |
| `dueDate` | `string \| null` | No | Set/clear due date |
| `planDate` | `string \| null` | No | Set/clear plan date |
| `orderNum` | `number` | No | Set order number for subtask ordering (lower numbers appear first) |

**Returns**: `{ success: true, data: { id, ...updates } }`

#### `focus_delete_task`
Delete a task by ID.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | **Yes** | Task UUID |

**Returns**: `{ success: true, id: string }`

#### `focus_add_task_comment`
Add a comment to a task.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `taskId` | `string` | **Yes** | Task UUID |
| `content` | `string` | **Yes** | Comment text |

**Returns**: `{ success: true, data: Comment }`

### Project Tools

#### `focus_list_projects`
List all projects. No arguments.

**Returns**: `{ success: true, data: Project[] }`

#### `focus_create_project`
Create a new project.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | `string` | **Yes** | 1–100 characters |
| `color` | `string` | **Yes** | Hex `#RRGGBB` |
| `priority` | `string` | No | `"p1"`, `"p2"`, `"p3"`, or `"p4"` (default: "p4") |
| `description` | `string` | No | Project description |
| `isFavorite` | `boolean` | No | Pin as favorite (default: false) |
| `kind` | `string` | No | `"project"` or `"group"` (default: "project") |
| `status` | `string` | No | `"working"`, `"frozen"`, `"complete"` or `"archived"` (default: "working") |
| `goalId` | `string` | No | Goal UUID, to make a Goal the Parent. Send this or `parentProjectId`, never both |
| `parentProjectId` | `string` | No | Project or Group UUID, to make it the Parent |
| `viewType` | `string` | No | `"list"`, `"board"` or `"roadmap"` (default: "list") |

**Returns**: `{ success: true, data: Project }`

#### `focus_update_project`
Update project by ID. Partial update. It cannot change the Parent.

**Returns**: `{ success: true, data: { id, ...updates } }`

#### `focus_delete_project`
Delete project by ID.

**Returns**: `{ success: true, id: string }`

### Goal Tools

#### `focus_list_goals`
List all goals. No arguments.

**Returns**: `{ success: true, data: Goal[] }`

#### `focus_create_goal`
Create a new goal.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | `string` | **Yes** | 1–100 characters |
| `priority` | `string` | **Yes** | `"p1"`, `"p2"`, `"p3"`, or `"p4"` |
| `color` | `string` | **Yes** | Hex `#RRGGBB` |
| `description` | `string` | No | Goal description |
| `dueDate` | `string` | No | ISO 8601 UTC |

**Returns**: `{ success: true, data: Goal }`

#### `focus_update_goal`
Update goal by ID. Partial update.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | **Yes** | Goal UUID |
| `name` | `string` | No | 1–100 characters |
| `priority` | `string` | No | New priority |
| `color` | `string` | No | Hex `#RRGGBB` |
| `description` | `string` | No | New description |
| `dueDate` | `string` | No | ISO 8601 UTC. `null` is accepted but does not clear it yet |

**Returns**: `{ success: true, data: { id, ...updates } }`

#### `focus_delete_goal`
Delete goal by ID. Its Projects and Habits stay, with no Goal. Its Milestone links go.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | **Yes** | Goal UUID |

**Returns**: `{ success: true, id: string }`

### Milestone Tools

A Milestone is a dated marker. It can be linked to any number of Goals and Projects (a Group counts
as a Project). Linking never changes a project's Parent.

**The link rule (create and update):** `goalIds` and `projectIds` are independent. A given array
**replaces** that kind of link in full; an **empty array** clears it; an **omitted** array leaves it
**unchanged**. To add one link, send the current ids plus the new one. An id that is unknown, or
belongs to another user, fails with an error and **nothing is saved**.

#### `focus_list_milestones`
List all milestones. No arguments.

**Returns**: `{ success: true, data: Milestone[] }`. Each Milestone has `goals` and `projects`: the
linked Goals and Projects/Groups as `{ id, name }`, sorted by name. A Milestone with no links has
`goals: []` and `projects: []`.

#### `focus_create_milestone`
Create a new milestone.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `title` | `string` | **Yes** | 1–200 characters |
| `targetDate` | `string` | **Yes** | ISO 8601 timestamp (a calendar day in the UI) |
| `description` | `string` | No | Max 1000 characters |
| `goalIds` | `string[]` | No | Goal UUIDs to link. Omitted or `[]` links no Goal |
| `projectIds` | `string[]` | No | Project or Group UUIDs to link. Omitted or `[]` links no Project |

**Returns**: `{ success: true, data: Milestone & { goalIds, projectIds } }`. `goalIds` and `projectIds` are the links as saved: an id sent twice comes back once, and an omitted list comes back as `[]`.

#### `focus_update_milestone`
Update milestone by ID. Partial update.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | **Yes** | Milestone UUID |
| `title` | `string` | No | 1–200 characters |
| `targetDate` | `string` | No | ISO 8601 timestamp |
| `description` | `string` | No | Max 1000 characters |
| `goalIds` | `string[]` | No | Replaces all Goal links. `[]` clears them. Omitted leaves them unchanged |
| `projectIds` | `string[]` | No | Replaces all Project/Group links. `[]` clears them. Omitted leaves them unchanged |

**Returns**: `{ success: true, data: { id, ...updates, goalIds?, projectIds? } }`. `goalIds` and `projectIds` are present only if you sent them, as saved: an id sent twice comes back once.

#### `focus_delete_milestone`
Delete milestone by ID. Its links go with it; the Goals and Projects stay.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | **Yes** | Milestone UUID |

**Returns**: `{ success: true, id: string }`

### Habit Tools

Only the two Habit reads that report Vacations are detailed here. Every tool's own description comes
over MCP. Habit, Check-in and Vacation dates are local calendar dates `YYYY-MM-DD`, never UTC
timestamps. "Today" is judged in the server's configured timezone (`FOCUS_TIMEZONE`).

#### `focus_list_habits`
List Habits in the user's Habit order, with their Streaks.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `status` | `string` or `string[]` | No | `"working"`, `"frozen"`, `"archived"`, or an array of them. Omit for every status |
| `date` | `string` | No | Local date `YYYY-MM-DD`. Adds `checkedIn` to each Habit. It does not change the date the Streak is computed for |

**Returns**: `{ success: true, data: Habit[], today, timeZone, vacation }`. Each Habit has `id`,
`title`, `description`, `emoji`, `status`, `goalId`, `orderNum`, `streak` and `longestStreak`
(and `checkedIn` with `date`). Streaks skip Frozen days and Vacation days.

`vacation` is the Vacation covering `today`, as `{ id, title, startDate, endDate }`, or `null`
when today is not inside one. It is one field for the whole response, because a Vacation applies
to every Habit.

#### `focus_list_check_ins`
List Check-ins in a date range, so a missed day can be told from a Frozen day or a Vacation day.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `from` | `string` | **Yes** | First local date `YYYY-MM-DD`, included |
| `to` | `string` | **Yes** | Last local date `YYYY-MM-DD`, included. At most 366 days from `from` |
| `habitIds` | `string[]` | No | Only Check-ins and Freeze periods of these Habits |
| `status` | `string` or `string[]` | No | Only Habits with this status |

**Returns**: `{ success: true, checkIns, freezePeriods, vacations }`.
- `checkIns`: `{ habitId, date }`.
- `freezePeriods`: the Freeze periods of the listed Habits overlapping the range, as
  `{ habitId, startDate, endDate }` (`endDate` is `null` while the Habit is still Frozen).
- `vacations`: the Vacations overlapping the range, as `{ id, title, startDate, endDate }`. A
  Vacation applies to every Habit, so `habitIds` and `status` never narrow `vacations`.

A day with no Check-in is a **missed day** only if it is in neither a Freeze period of that Habit
nor a Vacation. A Check-in on a skipped day still counts.

### Vacation Tools

A Vacation is one date range, such as a trip, that applies to **every** Habit at once. On Vacation
days a Streak neither counts a miss nor breaks, as on a Frozen day, and a Check-in on one still
counts. A Vacation never changes a Habit's status and creates no Freeze period.

**The rules (create and update):** dates are local calendar dates `YYYY-MM-DD`, both required on
create, and any date is allowed, past or future. `endDate` must not be before `startDate`; a
one-day Vacation has the same start and end. Vacations must not overlap: the error names the
existing Vacation by title and dates. A Vacation may start the day after another ends. A refused
call saves nothing.

#### `focus_create_vacation`
Create a Vacation.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `title` | `string` or `null` | No | 1–100 characters, e.g. `"Chiang Mai"`. Omitted or `null`: no title |
| `startDate` | `string` | **Yes** | First day, local date `YYYY-MM-DD` |
| `endDate` | `string` | **Yes** | Last day, included, local date `YYYY-MM-DD` |

**Returns**: `{ success: true, data: { id, title, startDate, endDate } }`. `title` is `null` when none was given.

#### `focus_list_vacations`
List Vacations overlapping a range, ordered by `startDate`.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `from` | `string` | No | First local date `YYYY-MM-DD` of the range, included. Omitted: no lower bound |
| `to` | `string` | No | Last local date `YYYY-MM-DD` of the range, included. Omitted: no upper bound |

With neither, every Vacation is returned. `from` after `to` is an error.

**Returns**: `{ success: true, data: Vacation[] }`, each `{ id, title, startDate, endDate }`.

#### `focus_update_vacation`
Update a Vacation by id. Partial.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | **Yes** | Vacation id, from `focus_list_vacations` |
| `title` | `string` or `null` | No | New title. `null` clears it. Omitted leaves it unchanged |
| `startDate` | `string` | No | New first day. Omitted leaves it unchanged |
| `endDate` | `string` | No | New last day. Omitted leaves it unchanged |

The date and overlap rules apply to the resulting range, so moving only `endDate` is checked
against the existing `startDate`. Streaks change on the next read. Sending only `id` is a no-op
that returns the current Vacation.

**Returns**: `{ success: true, data: { id, title, startDate, endDate } }`.

#### `focus_delete_vacation`
Delete one Vacation. Its days stop being skipped: a Habit's missed days inside it break its Streak
on the next read. Ask the user first.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | **Yes** | Vacation id |

**Returns**: `{ success: true, id: string }`

### Activity Tools

#### `focus_list_actions`
List activity log entries.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `actorType` | `string` | No | `"user"` or `"agent"` |
| `entityType` | `string` | No | `"task"`, `"project"`, `"goal"`, `"milestone"`, `"habit"`, or `"vacation"` |
| `entityId` | `string` | No | Specific entity UUID |
| `limit` | `number` | No | 1–100 (default: 50) |

**Returns**: `{ success: true, data: { actions } }`

#### `focus_mark_actions_read`
Mark activity log items as read.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `ids` | `string[]` | **Yes** | Array of action UUIDs |

**Returns**: `{ success: true, data: { markedCount } }`

#### `focus_create_agentic_action`
Create a manual agentic action log entry for a task.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `entityId` | `string` | **Yes** | Task UUID |
| `entityType` | `string` | **Yes** | Only "task" supported |
| `actionType` | `string` | **Yes** | "reviewed", "groomed", or "processed" |
| `comment` | `string` | No | Optional comment (max 2000 chars) |

**Returns**: `{ success: true, data: { entityId, entityType, actionType, comment } }`

**Agentic Action Types:**
- `reviewed` — Task was reviewed or inspected
- `groomed` — Task was refined, clarified, or prepared
- `processed` — Task was worked on or completed outside normal flow

**Usage Example:**
```json
{
  "name": "focus_create_agentic_action",
  "arguments": {
    "entityId": "task-uuid",
    "entityType": "task",
    "actionType": "groomed",
    "comment": "Clarified requirements with stakeholder"
  }
}
```

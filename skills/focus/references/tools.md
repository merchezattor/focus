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
| `parentId` | `string` | No | Parent goal/project UUID |
| `parentType` | `string` | No | `"goal"` or `"project"` (required if parentId set) |
| `viewType` | `string` | No | `"list"` or `"board"` (default: "list") |

**Returns**: `{ success: true, data: Project }`

#### `focus_update_project`
Update project by ID. Partial update.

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

**Returns**: `{ success: true, data: Goal }`

#### `focus_update_goal`
Update goal by ID. Partial update. dueDate can be cleared with `null`.

**Returns**: `{ success: true, data: { id, ...updates } }`

#### `focus_delete_goal`
Delete goal by ID.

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

### Activity Tools

#### `focus_list_actions`
List activity log entries.

**Arguments:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `actorType` | `string` | No | `"user"` or `"agent"` |
| `entityType` | `string` | No | `"task"`, `"project"`, `"goal"`, `"milestone"`, or `"habit"` |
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

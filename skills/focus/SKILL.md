---
name: focus
description: "Use this skill when the user wants to understand their priorities, plan towards their goals, manage goals, projects, habits, milestones, vacations or tasks, or view activity in the Focus app. Always use this skill for any task management operations."
---

# Focus Skill (Router)

Focus is mission control for the user's goals. Your job is to help them understand their priorities, stay focused on what matters now, and move towards their goals, using the Focus MCP server. Its tools cover goals, projects, habits, milestones, vacations and tasks. Tasks are a means to a goal: a shorter list of the right work helps the user more than a longer one.

**IMPORTANT:** This skill employs a **Progressive Disclosure Architecture**. Do not try to guess the workflows. Instead, read the specific reference file mapping below based on the user's intent BEFORE taking action.

---

## 📚 Skill Index & Routing
When a user asks you to perform an action, identify their intent and immediately **read the corresponding file** using the file viewing tool.

*   **Goals and Focus**
    *   *Intent:* "What should I focus on this week?", "Am I making progress on my Japan goal?", "Create a goal", "Which projects serve this goal?"
    *   *Read File:* `skills/focus/workflows/goals.md`
*   **Backlog Management** (Cold Storage)
    *   *Intent:* "What's in my backlog?", "Add task to backlog", "Show cold tasks", "Move to backlog", "Freeze task"
    *   *Read File:* `skills/focus/workflows/backlog.md`
*   **Tasks**
    *   *Intent:* "Create a task", "Update priority", "List high priority tasks", "Activate from backlog"
    *   *Read File:* `skills/focus/workflows/tasks.md`
*   **Projects**
    *   *Intent:* "Find a project ID", "Move a task to a project"
    *   *Read File:* `skills/focus/workflows/projects.md`
*   **Milestones**
    *   *Intent:* "What is this Milestone tied to?", "Link this Milestone to my Japan goal", "Create a milestone"
    *   *Read File:* `skills/focus/workflows/milestones.md`
*   **Habits and Vacations**
    *   *Intent:* "I'm going on a trip", "Add a Vacation", "Is my Streak safe while I'm away?", "Why did my Streak break?", "Did I miss that day or was I on Vacation?"
    *   *Read File:* `skills/focus/workflows/habits.md`
*   **Search**
    *   *Intent:* "Search for reports", "Find a specific task by keyword"
    *   *Read File:* `skills/focus/workflows/search.md`
*   **Activity Logs**
    *   *Intent:* "What did I do recently", "Show tasks the agent groomed"
    *   *Read File:* `skills/focus/workflows/activity.md`
*   **Learning Maps and Roadmaps**
    *   *Intent:* "Create a roadmap for React", "Plan a project timeline"
    *   *Read File:* `skills/focus/workflows/roadmaps.md`

### Helpful References
If you are unsure about exact formatting, check these references:
*   **Enums and Formats:** `skills/focus/references/enums_and_formats.md` (Contains priority IDs, status enums, and exact date format requirements)
*   **Tool API Specs:** `skills/focus/references/tools.md` (Detailed breakdown of every argument for every tool)

---

## 🛡️ Global Constraints & Guardrails
*Always apply these rules regardless of the workflow.*

### NEVER Do These
- **Never fetch all tasks then filter locally** — Always use server-side filters.
- **Never guess UUIDs** — Always fetch IDs from list endpoints first.
- **Never create tasks without priority** — priority is required.
- **Never assume the default listing shows everything** — Without `status`, `focus_list_tasks` and `focus_list_inbox` hide `cold` and `archived` tasks. Pass `status: "all"` for every status, or an array of any of `todo`, `in_progress`, `review`, `done`, `cold`, `archived`.

- **Never send only the new id to add a Milestone link** — `goalIds` and `projectIds` replace that kind of link in full. Send the current ids from `focus_list_milestones` plus the new one; `[]` clears; leaving it out changes nothing.

- **Never set Habits to Frozen for a trip** — Create a Vacation (`focus_create_vacation`): one date range that every Habit's Streak skips, with no status change. Frozen is for an open-ended pause of one Habit.

### Always Do These
- **Always use filters** — Even simple searches should use the server-side `search` parameter.
- **Always validate dates** — Use ISO 8601 UTC format with `Z` suffix for tasks, projects, goals and milestones. Habit, Check-in and Vacation dates are the exception: they are local calendar dates written `YYYY-MM-DD`, with no time and no `Z`.
- **Always confirm destructive actions** — Ask the user before delete operations.
- **Always create tasks with status "cold" by default** — This ensures tasks land in backlog, preventing user overwhelm.

### Edge Cases
- `focus_list_tasks` returns empty array → "No tasks match your filters. Try adjusting the search criteria."
- If task/project/goal ID doesn't exist → Tool returns error with `isError: true`. Explain clearly to user.
- Multiple array filters (priority, status) are OR'd within the array, but AND'd between different arrays. An empty `status` array is rejected; omit `status` for the default listing.
- List results are paged: the response has `page: { total, offset, limit, hasMore }`. While `page.hasMore` is true, call again with `offset` increased by the number of results received.
- Listed tasks carry `commentCount`, not comment bodies. Use `focus_get_task` to read comments.

---

## 🔄 Task Status Flow

```mermaid
flowchart LR
    A[Agent creates task] --> B[Backlog: cold]
    B -->|User activates| C[Active: todo]
    C -->|User freezes| B
    C -->|Work starts| D[In Progress: in_progress]
    D -->|Work done| E[Completed: done]
```

**Key insight:** Agent-created tasks default to `status: "cold"` (backlog). Users activate them when ready to focus.

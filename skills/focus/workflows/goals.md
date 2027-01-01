# Goals

A Goal is a top-level objective. It has no status. Projects, Groups and Habits can sit under one, and
Milestones can link to it. Use this workflow for a Goal itself, and for "what should I focus on?".

## Find what belongs to a Goal
1. Call `focus_list_goals` and match the name. Never guess a UUID.
2. Call `focus_list_projects`. Keep each item whose `goalId` is the Goal, then their Descendants:
   items whose `parentProjectId` is one already kept, at any depth.
3. Call `focus_list_habits` and keep the Habits whose `goalId` is the Goal.
4. Call `focus_list_milestones` and keep the Milestones whose `goals` include it.

A Task has no Goal of its own. It belongs to one through its Project.

## Review progress on a Goal
**When user asks**: "Am I making progress on my Japan goal?"

1. Find what belongs to the Goal, as above.
2. For each Working project, count its Tasks. Call `focus_list_tasks` with its `projectId` and
   `limit: 1`, and read `page.total`:
   - `status: ["done"]`: finished
   - `status: ["todo", "in_progress", "review"]`: open
   - `status: ["cold"]`: set aside in the backlog
3. Read each Working Habit's `streak` and `longestStreak`.
4. Read the next Milestone's `targetDate`, and the Goal's `dueDate` if it has one.
5. Answer in this order: what has moved, what is stuck, and one suggested next step.

- Do not turn the counts into a percentage for the Goal. Tasks differ in size, and Habits have no end.
- `done` totals say how much is finished, not when. Do not call a Goal "on track" from them alone.
- Frozen projects and Habits are paused on purpose. Mention them, but not as failures.
- If nothing belongs to the Goal, say so, and offer to plan a first Project or Habit.

## Choose what to focus on
**When user asks**: "What should I focus on this week?"

1. Call `focus_list_goals`. `p1` is the highest priority.
2. Call `focus_list_tasks` for each of these, and follow `page.hasMore`:
   - `dueDate: "overdue"`, then `dueDate: "today"`
   - `status: ["in_progress"]`
   - `priority: ["p1"]`
3. Call `focus_list_milestones` for dates coming up.
4. Trace each Task to its Goal through its Project.
5. Suggest **at most three** things. For each, name the Goal it moves and why it matters now.
   Finishing started work comes before starting more.
6. Say plainly if a `p1` Goal has nothing open under it, or if urgent work serves no Goal.
7. Ask before changing anything. Once the user agrees, set `planDate` with `focus_update_task`, and
   `status: "todo"` on a Task that comes out of the backlog.

## Create a Goal
1. Call `focus_list_goals` first, so you do not create one twice.
2. Ask for the priority if the user has not given one.
3. Call `focus_create_goal`. `name`, `priority` and `color` are required.

```json
{
  "name": "focus_create_goal",
  "arguments": { "name": "Speak Japanese", "priority": "p1", "color": "#4F46E5" }
}
```

## Put work under a Goal
| Work | How |
|------|-----|
| A new Project or Group | `focus_create_project` with `goalId` |
| An existing Project or Group | Not possible over MCP. Ask the user to set its Parent in the web app |
| A Habit | `focus_create_habit` or `focus_update_habit` with `goalId` |
| A Milestone | `focus_update_milestone` with `goalIds`: read `milestones.md` first, the list replaces |

## Change or delete a Goal
- `focus_update_goal` takes the `id` and only the changed fields.
- A deadline can be moved but not cleared yet, here or in the web app: `dueDate: null` reports
  success and changes nothing. Tell the user so.
- `focus_delete_goal` cannot be undone. Its Projects and Habits stay, with no Goal. Its Milestone
  links go. Say this, and confirm first.
- Both report success for an id that does not exist, so take the `id` from `focus_list_goals` and
  call it again afterwards to check.

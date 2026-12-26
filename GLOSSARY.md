# Glossary

Shared vocabulary for Focus. Use these words in code, UI, and docs.

**Goal**
A top-level objective. It can be the Parent of a project or group. It has no status.

**Project**
An item with `kind = project`. It holds tasks and has a status.

**Group**
An item with `kind = group`. It organises projects and is a valid Parent. It has a status like any project.
_Avoid_: folder, category

**Kind**
Whether an item is a Project (`kind = project`) or a Group (`kind = group`). On the Projects page it is a column and a filter, not a section heading.

**Parent**
The single thing a project or group sits under: one Goal, or one project or group, or nothing ("No Parent"). It is exclusive: never a Goal and a project at once.

**Descendant**
Any project or group reachable from a project by following its children down, at any depth. A project's Descendants can never be its Parent, because that would create a cycle.

**Working**
Status of a project or habit that is in progress.
_Avoid_: active, In Progress

**Frozen**
Status of a project or habit that is paused.

**Complete**
Status of a project that is finished.

**Archived**
Status of a project or habit that is put away.
_Avoid_: Other (as a catch-all section name)

## Milestones

**Milestone**
A dated moment you work toward. It has a title, an optional description and a date.

**Milestone link**
A connection from a Milestone to a Goal or Project (a Group counts as a Project). It is many-to-many: a Milestone has any number of links, and a Goal or Project can link to any number of Milestones. It is separate from Parent: linking never changes a project's Parent.

## Habits

**Habit**
A daily practice you track. It has a title, an emoji and a status, and can sit under one Goal.

**Habit order**
The user's own sequence of their Habits, set by dragging them on the Habits page. Today's Habits group, the Habits page, the calendar's emoji strip and the Habit list from MCP all use it. A new Habit goes last.

**Check-in**
A mark that a Habit was practised on one local date.
_Avoid_: Done, Complete (those are task and project statuses)

**Backfill**
Making a Check-in for a past local date, to fix history. Any past date is allowed, also one before the Habit was created or inside a Freeze period. A date after today never is.

**Streak**
The number of consecutive days with a Check-in, ending yesterday or today. Frozen days and Vacation days are skipped; a missed Working day resets it.

**Longest streak**
The highest Streak a Habit has ever reached.

**Freeze period**
The dates a Habit was Frozen. Streaks skip them.

**Vacation**
One date range, a start and an end local date, that applies to every Habit at once, with an optional title such as "Chiang Mai". Streaks skip its days like Frozen days, and a Check-in on one still counts. It never changes a Habit's status and creates no Freeze periods. Vacations may not overlap. An open-ended pause is Frozen, not a Vacation.
_Avoid_: holiday, trip (as a name for the record)

## Task statuses

These describe a task, not a project. A task is stored with exactly one of six statuses.

**Todo**
Status of a task that is ready to be worked on.

**In progress**
Status of a task being worked on now.

**Review**
Status of a task that is waiting to be checked. It can be set on create and update, and is listed with `status: "all"` or by name.

**Done**
Status of a task that is finished. "Complete a task" means set its status to Done.
_Avoid_: Complete (that is a project status)

**Cold**
Status of a task in the backlog. A task created through MCP without a status starts Cold. The Default listing hides it.

**Archived (task)**
Status of a task that is put away. The Default listing hides it.

**Default listing**
A task list call with no status filter. It hides Cold and Archived tasks. `status: "all"` is the one way to list every status.

**Page**
One response from a task list call: `{total, offset, limit, hasMore}`. `total` counts every matching task, ignoring limit and offset. `hasMore` is true when more tasks remain after this page.

# 0009. Vacations are their own record

## Status

Accepted, 2026-12-26. Amends ADR 0006 §4.

## Context

A trip breaks every Streak the user has. A Frozen Habit is skipped (ADR 0006), but pausing every Habit one by one is a chore: each needs its own status change and Freeze period, the user then has to remember to resume each, and a Habit added in the middle of the trip is not covered. The user wants to say "I'm away from 10 to 20 December" once.

Focus is agent-first for this feature. The user tells an agent "I'm going on a trip", and the agent reads the calendar and records it. Later an agent analysing Habit history has to tell a Vacation day from a missed day.

## Decision

1. A Vacation is one row in its own table, `vacations`: an id, an optional title, a start date and an end date, plus `user_id`. It is one shared record per user, not per-Habit Freeze periods, and it is tied to no Habit. One record means the user can edit the dates once, and a Habit added later is covered.
2. A Vacation never sets a Habit to Frozen and creates no Freeze period. Habits keep their status. An open-ended pause stays the existing Frozen status.
3. Streak math reads Check-ins, Freeze periods and Vacations (ADR 0006 §4, amended). A day inside any Vacation is skipped like a Frozen day: it neither counts a miss nor breaks the Streak. A Check-in on it still counts (+1). A day inside both a Vacation and a Freeze period is skipped once. A Vacation applies to every Habit, including a Habit created during it, because the Streak reads Vacations, not a Habit's own history. The Archived display rule (current Streak 0, Longest streak kept) is unchanged.
4. Dates are the user's local calendar dates, `YYYY-MM-DD`, both required. The end date must not be before the start date, and a one-day Vacation (start equals end) is allowed. Any dates are allowed, past and future, so a forgotten trip can be backfilled.
5. Overlapping Vacations are refused, and the error names the existing Vacation (its title if it has one, and its dates). Adjacent ranges, where one ends the day before the next starts, are allowed. Updating a Vacation checks the resulting range against the others, not against itself.
6. Vacations are created, edited and deleted only through MCP: `focus_create_vacation`, `focus_list_vacations`, `focus_update_vacation` and `focus_delete_vacation`. This is an agent-first experiment. If it fails, the fallback is a create/edit dialog on the Habits page. The web only shows Vacations, read-only: see Amendment 2026-12-26.
7. MCP reads return the raw dates, not only derived Streaks: `focus_list_vacations`, a `vacations` field on `focus_list_check_ins` for its range, and a `vacation` field on `focus_list_habits` for the Vacation covering today (user today per `FOCUS_TIMEZONE`, ADR 0006 Amendment 2026-12-21), or `null`.
8. Vacation writes are logged to the activity log with entity type `vacation`, like every other MCP write.
9. Deleting a user deletes their Vacations (`ON DELETE cascade`). Nothing else points at `vacations`.

## Consequences

- Editing the dates once changes every Habit's Streak on the next read, since Streaks are computed on every read and never stored.
- A Habit added in the middle of a trip is covered with no extra step.
- The web Streaks (Today and the Habits page) honour Vacations through the shared core computation, with no change in `apps/web`.
- Overlap is enforced in core, inside the write transaction, not by a database constraint. An exclusion constraint on a date range needs the `btree_gist` extension and a hand-written migration. Focus has one user, so two writes racing to create overlapping Vacations is not a real risk. The database does enforce that the end date is not before the start date.
- Deleting a Vacation gives its days back to ordinary rules: a day with no Check-in then breaks a Streak.
- Since Amendment 2026-12-26 the web shows Vacations read-only. They are still created, edited and deleted only through an agent.

## Alternatives rejected

- Per-Habit Freeze periods, written for every Habit when a trip is created: changing the dates means editing every Habit's period, and a Habit created mid-trip would need its own. It also flips each Habit's status, which hides the difference between "paused for good" and "away this week".
- Setting every Habit to Frozen for the trip: it needs a second step to resume each Habit, which is easy to forget, and an agent cannot tell afterwards that the pause was a trip.
- Storing Vacation days as "skip" Check-ins: one fake row per Habit per day, which muddies "days with a Check-in" (the same reason ADR 0006 gives).
- A create/edit dialog on the Habits page first: this ticket tests whether an agent managing Vacations is enough. The dialog is the named fallback.

## Amendment 2026-12-26: read-only web display

Decision 6 left the web out. The web now shows Vacations, and only shows them:

- `GET /api/vacations` returns `{ vacations }`: the signed-in user's Vacations as `{ id, title, startDate, endDate }`, by start date. It takes no query parameters and is the only method on that path, so the web has no create, edit or delete control and no write route. Decision 6 stands: Vacations are created, edited and deleted only through MCP, and the dialog on the Habits page is still the fallback.
- Today: while the device's local today is inside a Vacation, its end date included, the Habits group header shows the chip `🏖️ Vacation until Dec 30` (the app's `MMM d` date style). The Habit rows, check-ins and Streak chips are unchanged. With no Working Habits there is no Habits group, so no chip.
- Calendar: every day inside a Vacation, past or future, shows 🏖️ next to that day's Habit emoji strip, whether or not it has Check-ins.
- The web decides "inside a Vacation" from the device's local date, like Check-ins (ADR 0006 decision 3). The server sends every Vacation and never judges today.

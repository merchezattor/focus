# 0006. Habit Freeze periods are their own record

## Status

Accepted, 2026-12-20.

## Context

A Streak counts consecutive days with a Check-in, and it must skip the days a Habit was Frozen. So Focus needs the history of when a Habit was Frozen, not only its current status. The current status says nothing about last month.

## Decision

1. Store Freeze periods per Habit, as their own record: a start date and an end date. An open period has no end date and means the Habit is Frozen now.
2. A Habit going Working to Frozen starts a Freeze period. Leaving Frozen, for Working or for Archived, ends it. A Habit has an open Freeze period exactly when it is Frozen. Going Archived to Frozen also starts one.
3. Dates are the user's local calendar dates. The web client sends its local date with the status change. The server never uses its own clock or timezone for them. The one exception is MCP, whose callers have no client to send a local date: there, "today" is the date now in the configured user timezone (`FOCUS_TIMEZONE`, default `Asia/Bangkok`), never UTC and never the host's timezone. See Amendment 2026-12-21.
4. Streak math reads only Check-ins, Freeze periods and Vacations. Vacations came later: see ADR 0009 and Amendment 2026-12-26.
5. Deleting a Habit deletes its Freeze periods.

## Consequences

- Recording starts with the Habits page, before Streaks exist, so no history is lost when Streaks arrive.
- A Habit has at most one open Freeze period at a time.
- If a device timezone change makes the end date earlier than the start date, the end date is set to the start date.

## Alternatives rejected

- Derive Freeze periods from the activity log: this couples Streaks to an audit log that is read, marked and changed for other reasons.
- Store frozen days as "skip" Check-ins: this writes one fake row per frozen day and muddies "days with a Check-in".

## Amendment 2026-12-21: MCP "today"

The MCP tools for Habits and Check-ins have no client to send a local date, so the server needs one "user today" for them. Focus is single-user, so it is one configured timezone, not a column per user.

- `FOCUS_TIMEZONE` is an IANA timezone name and defaults to `Asia/Bangkok`. An invalid value fails the MCP call with a clear error. It is read through one core helper, `userTodayNow` in `user-time-zone.ts`, built on `userToday` in `local-dates.ts`, which uses `Intl.DateTimeFormat` with the zone: no hardcoded offset.
- Check in and Undo Check-in still require an explicit `date`. A date after user today is refused, with the same core rule the web uses; the error names the timezone.
- List Habits computes the Streak as of user today. A status change without a `localDate` starts or ends its Freeze period on user today.
- The web client still sends its own local date, and the web API is unchanged.
- If the user moves to another timezone, they change the setting. Until then, "today" for an agent is the configured zone's today.

## Amendment 2026-12-26: Vacations

Decision 4 now reads: Streak math reads only Check-ins, Freeze periods and Vacations. A Vacation is one date range for every Habit, kept in its own record (ADR 0009).

- A day inside a Vacation is skipped exactly like a Frozen day: it neither counts a miss nor breaks the Streak, and a Check-in on it still counts. A day inside both a Vacation and a Freeze period is skipped once.
- Vacations never touch this ADR's record: a Vacation never sets a Habit's status and never creates, starts or ends a Freeze period. Decisions 1, 2 and 5 are unchanged, so a Habit has an open Freeze period exactly when it is Frozen.
- The Archived display rule is unchanged: a current Streak of 0, Longest streak kept.
- Vacation dates are local calendar dates like the rest of decision 3. MCP reads that need "today" use the same `FOCUS_TIMEZONE` rule (Amendment 2026-12-21).

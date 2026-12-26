# Habits and Vacations

A Habit is a daily practice. A Check-in marks it practised on one local date. A Streak counts
consecutive days with a Check-in, ending yesterday or today. Frozen days and Vacation days are
skipped: they neither count a miss nor break it.

All dates here are the user's **local calendar dates**, `YYYY-MM-DD`. Never send a UTC timestamp.

## Frozen or Vacation?

| The user says | Use |
|---------------|-----|
| "I'm going on a trip 10–20 Dec" (a known end date, all Habits) | A **Vacation**: `focus_create_vacation` |
| "Pause meditation for now" (no end date, one Habit) | **Frozen**: `focus_update_habit` with `status: "frozen"` |

A Vacation applies to every Habit at once, also to Habits created during it. It never sets a Habit
to Frozen, so **do not set Habits to Frozen for a trip**. A Check-in on a Vacation day still counts.

## Plan a trip
**When user says**: "I'm going to Chiang Mai next week." Or you read a trip in their calendar.

```
1. Find the first and last day away, as local dates. Ask the user if the end is unclear.
2. Call focus_list_vacations with from/to set to those dates.
   - A Vacation already there: show it and ask whether to change it (step 4) instead.
3. Call focus_create_vacation with title (optional), startDate and endDate.
4. To change a Vacation, call focus_update_vacation with its id and only the changed fields.
```

```json
{
  "name": "focus_create_vacation",
  "arguments": { "title": "Chiang Mai", "startDate": "2026-12-10", "endDate": "2026-12-20" }
}
```

- `endDate` before `startDate` is refused. Start equal to end is a one-day Vacation.
- Past dates are fine: a forgotten trip can be backfilled.
- An overlap is refused and the error names the existing Vacation (title and dates). Either
  update that one, or choose dates that do not touch it. A Vacation may start the day after
  another ends.
- `focus_update_vacation`: an omitted field keeps its value, `title: null` clears the title. The
  rules apply to the resulting range.
- `focus_delete_vacation` removes one Vacation. Its days count again, so a Habit's missed days
  in it break the Streak. Confirm with the user first.

## Is the user on Vacation now?
Call `focus_list_habits`. Its `vacation` field is the Vacation covering today, or `null`. Streaks in
the same response already skip Vacation days.

## Missed day or Vacation day?
When analysing history, call `focus_list_check_ins` for the range. A day with no Check-in is a
missed day only if it is in none of:
- that Habit's `freezePeriods` (Frozen days), and
- `vacations` (every Habit's Vacation days, never narrowed by `habitIds` or `status`).

For a wider look, `focus_list_vacations` returns every Vacation with no bounds.

## Check in
`focus_check_in` takes an explicit `date`: never assume today. Any past date is allowed, also on a
Vacation day; a date after today is refused.

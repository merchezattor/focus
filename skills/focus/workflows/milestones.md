# Milestones

A Milestone is a dated marker the user is heading toward. It can be linked to Goals and to
Projects (a Group counts as a Project), so you can see what each Milestone is tied to.

## See what a Milestone is tied to
1. Call `focus_list_milestones`.
2. Read `goals` and `projects` on each Milestone: `{ id, name }` pairs. Empty arrays mean no links.

## Link a Milestone
1. Find the Milestone's `id` with `focus_list_milestones`.
2. Find the Goal and Project ids with `focus_list_goals` and `focus_list_projects`. Never guess a UUID.
3. Call `focus_update_milestone` with `goalIds` and/or `projectIds`.

A given array **replaces** that kind of link in full, so **send the whole list**, not only the new
id: take the ids already on the Milestone from step 1 of the previous section and add the new one.

| You send | Result |
|----------|--------|
| `goalIds: [a, b]` | The Milestone's Goal links become exactly `a` and `b` |
| `goalIds: []` | All Goal links are cleared |
| `goalIds` left out | Goal links stay as they are |

`projectIds` follows the same rule, independently of `goalIds`.

`focus_create_milestone` takes the same two optional arrays to link on creation.

## If it fails
An id that is unknown or belongs to another user returns an error (`isError: true`) and nothing is
saved, not even the other fields of the update. Re-fetch the ids from the list tools and retry.

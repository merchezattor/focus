# 0008. Milestone links are their own record

## Status

Accepted, 2026-12-22.

## Context

A Milestone is a dated moment you work toward. To see the big picture, the user wants to say which Goals and Projects lead to it: "Moving to Japan" is reached through the Japanese N3 project and the Japan Relocation group. The links are many-to-many in both directions.

Parent (`GLOSSARY.md`) cannot carry this. It is a single exclusive slot on a project or group (`goal_id` or `parent_project_id`), and it describes where a project sits, not what it leads to.

## Decision

1. A Milestone link is a row in its own table, `milestone_links`: `milestone_id`, plus exactly one of `goal_id` or `project_id`, plus `user_id`. A Group is a Project, so it uses `project_id`. A check constraint enforces "exactly one target".
2. Uniqueness is per Milestone: `(milestone_id, goal_id)` and `(milestone_id, project_id)`. The same Goal or Project can link to many Milestones, and a Milestone cannot link to the same one twice.
3. Parent is not touched. No column on `milestones`, `goals` or `projects` changes.
4. Deleting a Milestone, a Goal or a Project removes only its links, through `ON DELETE cascade` on the link table's foreign keys. Nothing points at `milestone_links`, so no delete can reach the other side. `deleteGoal`, `deleteProject` and `deleteMilestone` need no code for this.
5. Links are scoped to the signed-in user. Saving a Milestone's links looks up the Milestone, every Goal and every Project by id and owner, and fails with nothing written if one is not the caller's. Reads filter on `milestone_links.user_id`.
6. Saving a Milestone with links is one transaction. On create, a list left out means none of that kind. On update (PUT), `goalIds` and `projectIds` are handled one by one: a list that is sent replaces that kind of link, an explicit `[]` clears that kind, and a list left out keeps that kind as it is. An update that sends neither list leaves every link alone.
7. The web "Linked to" field is a multi-select of the Parent picker's grouped, searchable list (ADR 0001) without "No Parent". Each Milestone row shows one chip per linked item.
8. MCP was left alone at first: `readMilestones` and the MCP milestone tools did not read or write links; they only gained the delete cascade. See Amendment 2026-12-22.

## Consequences

- A link to a Goal or Project the user later loses to a delete simply disappears. A link whose target the web client cannot name (not loaded yet) shows no chip.
- MCP clients can see and set links since Amendment 2026-12-22.
- Deadline inheritance, at-risk flags, progress rollups and the Map are out of scope here.

## Alternatives rejected

- Reuse Parent: it is exclusive and single, and it means "sits under", not "leads to".
- Two tables, `milestone_goals` and `milestone_projects`: twice the schema and queries for no gain over one table with a one-target check.
- Arrays of ids on `milestones`: no foreign keys, so a deleted Goal would leave dangling ids and the cascade would be hand-written.

## Amendment 2026-12-22

Decision 8 left MCP out. The MCP milestone tools now read and write links, so an agent grooming the backlog can see what a Milestone is tied to and link it for the user:

- `focus_list_milestones` returns, for each Milestone, `goals` and `projects`: the linked Goals and Projects (Groups included) as `{ id, name }`, sorted by name. A Milestone with no links has two empty arrays.
- `focus_create_milestone` and `focus_update_milestone` take optional `goalIds` and `projectIds`, with the same rule as decision 6: a list that is sent replaces that kind of link, an explicit `[]` clears that kind, and a list left out keeps that kind as it is. On create, a list left out means none of that kind. An update that sends neither list leaves every link alone.
- The owner checks are decision 5's, through the same `replaceMilestoneLinks`: an unknown id, or one that is another user's, fails with an error that says nothing was saved.
- The Milestone write and its links are one transaction, as in decision 6.
- The response of create and update reports the links as saved: an id sent twice is one link.

The rest of decision 8 stands: the delete cascade needs no MCP code.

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
8. MCP is left alone. `readMilestones` and the MCP milestone tools do not read or write links; they only gain the delete cascade.

## Consequences

- A link to a Goal or Project the user later loses to a delete simply disappears. A link whose target the web client cannot name (not loaded yet) shows no chip.
- MCP clients cannot see or set links until a later ticket adds them.
- Deadline inheritance, at-risk flags, progress rollups and the Map are out of scope here.

## Alternatives rejected

- Reuse Parent: it is exclusive and single, and it means "sits under", not "leads to".
- Two tables, `milestone_goals` and `milestone_projects`: twice the schema and queries for no gain over one table with a one-target check.
- Arrays of ids on `milestones`: no foreign keys, so a deleted Goal would leave dangling ids and the cascade would be hand-written.

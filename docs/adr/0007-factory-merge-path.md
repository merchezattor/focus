# 0007. Factory merge path

## Status

Accepted, 2026-12-21. Amends ADR 0002 §1 (the CI steps) and §8 (the ruleset).

## Context

Focus has CI (ADR 0002), but nothing merges without a person, the review rules live in `CLAUDE.md`, and `pnpm check` only formats.

## Decision

1. `pnpm check` is the single gate command, and CI runs exactly it. It runs Biome (no write), typecheck, the unit tests, the web build and the route-tree diff. `pnpm fix` is the formatter. `ci-ok` is the one job that says whether CI passed: it needs every other job, runs with `if: always()`, and passes only when each of them succeeded.
2. Auto-merge merges a pull request once the reviewer account `rolo-rev` has approved its head commit and `ci-ok` passed.
3. The Claude Code Review bot re-runs on every push and requests changes on gate weakenings and P0 findings. Its review counts only on the head commit.
4. A pull request waits for a person when it touches a hold path, carries `ready-for-human` or `needs-info`, or has changes requested.
5. A GitHub ruleset on `main` requires `ci-ok`, one approving review and no direct pushes. A person applies it.
6. After merge, the Factory's devops profile deploys with `pnpm komodo:deploy`.

The rules for agents and reviewers live in `AGENTS.md` (how work flows) and `CODING_STANDARDS.md` (what a pull request review holds a change to).

## Consequences

- One command, one pass or fail, for a person, an agent and CI alike.
- ADR 0002 §1 listed the CI steps one by one. They now live in the `check` script, so a new gate is added in one place.
- ADR 0002 §8 required the `ci` status check. Until a person applies the ruleset above, the old `ci` rule keeps working, because the `ci` job keeps its name.
- Decisions 2 to 5 take effect as auto-merge, the review bot changes and the ruleset land.

## Alternatives rejected

- **The Claude review advisory-only**: real findings could not hold a merge.
- **A ruleset requiring only `ci-ok`**: approval would be enforced in one place only.
- **A justfile**: a second task runner in a pnpm repo.
- **Holding the Dockerfile, compose and migrations**: most schema tickets would wait for a person.

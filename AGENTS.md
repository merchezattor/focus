## Checks

Run `pnpm check` before every commit. It runs Biome (no write), typecheck, the unit tests of
`packages/core`, `apps/api` and `apps/web`, the web build, and then fails if the build changed
`apps/web/src/routeTree.gen.ts`: commit the regenerated tree with the route change. CI runs exactly
this command, and its `ci-ok` job says whether CI passed.

`pnpm fix` formats and applies Biome's safe fixes. `pnpm lint`, `pnpm typecheck` and `pnpm test`
run the parts. `pnpm test:e2e` runs the browser journeys against a running stack and is not part
of `pnpm check`.

The pre-commit hook (Lefthook) runs Biome on the staged files. The commit-msg hook
(`scripts/commit-msg.mjs`) refuses a commit message without a body, because the body says why
(`CODING_STANDARDS.md`): trailers alone are not a body, and git's merge, `fixup!` and `squash!`
commits pass. A failing hook or check is fixed at its cause. Every check stays, at its strength:
never skip, delete or loosen one, and never commit with `--no-verify`.

## Escalating

Label the issue or pull request `ready-for-human`, say why in a comment, and stop, when the work
needs:

- a decision only a person can make;
- a secret;
- an infrastructure change;
- or a gate still fails after two honest attempts to fix it.

A question for the author gets `needs-info` instead.

## Standards

`CODING_STANDARDS.md` is what a pull request review holds a change to: read it before you write
code, and when you review.

The pull request review is the `Claude Code Review` workflow. It runs on every push to a non-draft
pull request from this repository, posts [P0] and [P1] findings inline with one summary, and
requests changes on any [P0] or gate weakening (`CODING_STANDARDS.md`, "Gates"). It never approves.
A fix is a new push: the review runs again on the new head.

## Working a ticket

1. Take a `ready-for-agent` issue whose blockers are all closed and that has no assignee. Assign
   it to yourself first, so no other session takes it.
2. Work it on one branch, in one pull request, test-first against its acceptance criteria.
3. The ticket is finished when every acceptance criterion is met and `pnpm check` is green. Open
   the pull request from `.github/pull_request_template.md`, with `Closes #<n>` and the issue's
   criteria ticked. A criterion left unmet goes under "Not covered", with its own issue.
4. Blocked: see Escalating.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for merchezattor/focus, using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

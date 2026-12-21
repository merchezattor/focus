# Coding standards

The judgement calls a change is held to. What a tool can decide is a check, not a rule here:
Biome, the typecheck, the tests and the build fail CI when a change breaks them, so this file does
not repeat them. `/code-review` and the pull request review read this file. Each rule is written
as the target. The pull request review flags a break of any rule here as [P1] or higher.

## Words

- Name domain concepts with the terms in `GLOSSARY.md`, in code, tests, commits, issues and pull
  requests. A concept the glossary lacks goes to `/domain-modeling` before it gets a name.
- A change that departs from an ADR in `docs/adr/` amends or supersedes that ADR in the same pull
  request, and says so in the pull request.
- Process docs say "pull request review", never a bare "Review" or "Done": those are task
  statuses in `GLOSSARY.md`. `GLOSSARY.md` stays domain-only, so no gate or process terms go in it.

## API and data

- **Pinned runtime dependencies.** Every runtime dependency of `apps/api` and `packages/core` is
  pinned to an exact version (no `^` or `~`) and mirrored in the root `pnpm.overrides`. The API
  image is built with `pnpm --prod deploy`, which ignores `pnpm-lock.yaml`, so a range can silently
  float on rebuild. See `docs/deployment.md`.
- **Auth matches the schema.** `better-auth` is pinned to match the DB schema. A version bump comes
  with a matching migration.
- **Schema changes ship a migration.** A change under `packages/core/src/db` that alters the
  schema comes with a generated migration in `packages/core/drizzle`.
- **Routes are scoped to the user.** A route in `apps/api/src/routes` scopes every read and write to
  the authenticated user. No query can return or modify another user's data.

## Tests

- A test name is a sentence that states the behaviour, such as
  `it("gives a Habit a Streak of zero before its first Check-in")`.
- A test fails when the behaviour breaks. A bug fix comes with the test that went red on it.
- A flaky test is a bug. It gets its own issue and is fixed there. It is never skipped, or retried
  until it passes.
- A Playwright spec finds elements with auto-waiting locators (`getByRole`, `getByLabel` and the
  like) and asserts with web-first assertions (`await expect(locator)...`). It never waits a fixed
  time, such as `waitForTimeout`.

## Gates

A gate is a check that decides whether a change merges: Biome, the typecheck, the unit tests, the
build and route-tree check, the pull request review, and auto-merge. A change that removes,
loosens or works around a gate needs a very strong reason, stated in the pull request. An
exemption, a skipped test and a raised timeout each count as loosening.

The Biome configuration on main when ADR 0007 merged (#46) is the baseline. Rules already off
stay as they are. Turning another rule off or down, or adding an ignore or override, is a
loosening. Tightening is welcome as its own ticket.

The pull request review always flags these as gate weakenings, and requests changes however the
pull request justifies them, so a person decides:

- a change that loosens `biome.json` or any `tsconfig*.json`;
- a test that is deleted or skipped: `it.skip`, `describe.skip`, `test.skip`, `.todo`, `.only`,
  `test.fixme`, or a removed test file or test. A deleted test shows up only in the deleted lines
  of the diff, so the review reads those too.

A hold path is a file that decides what a merge must pass. A pull request that touches one waits
for a person. The list is `HOLD_PATHS` in `.github/workflows/automerge.yml`, and `AGENTS.md`
repeats it under "Merging".

## Commits and pull requests

- A commit subject is one plain sentence saying what the change does, in the imperative. The body
  says why, and what a reviewer would otherwise have to work out.
- A pull request follows `.github/pull_request_template.md`. It links its issue with
  `Closes #<n>`. What it leaves undone gets its own issue, listed under "Not covered".
- Comments say why the code is the way it is; the code says what it does.

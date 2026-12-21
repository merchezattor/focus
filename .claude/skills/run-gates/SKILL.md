---
name: run-gates
description: Run the merge gates before committing, pushing, or opening a PR (/commit-push-pr) in Focus. Use when a change is ready to ship.
---

# Run the gates

CI runs exactly this command on every PR and on `main`. Run it locally first.

1. `pnpm check`. It passes when it exits 0. It runs Biome (no write), typecheck, the unit tests, the web build, and then the route-tree diff.
2. A Biome failure: `pnpm fix` applies the safe fixes and formatting. Fix what is left by hand.
3. A route-tree diff failure: the build regenerated `apps/web/src/routeTree.gen.ts`. Commit the regenerated tree with the route change, then run `pnpm check` again.

A red gate gets fixed at its cause before you ship. Pre-commit already runs Biome on staged files; `pnpm check` adds the slow gates (typecheck, test, build).

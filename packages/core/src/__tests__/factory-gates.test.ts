import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const pkg = JSON.parse(read("package.json")) as {
	scripts: Record<string, string>;
};
const ci = read(".github/workflows/ci.yml");

/** The text of one top-level job in ci.yml (2-space indent), up to the next job. */
function job(id: string): string {
	const start = ci.search(new RegExp(`^  ${id}:\\s*$`, "m"));
	expect(start, `job ${id} in ci.yml`).toBeGreaterThanOrEqual(0);
	const rest = ci.slice(start + 1);
	const next = rest.search(/^ {2}[\w-]+:\s*$/m);
	return next === -1 ? rest : rest.slice(0, next);
}

const jobIds = [
	...ci.slice(ci.indexOf("\njobs:")).matchAll(/^ {2}([\w-]+):\s*$/gm),
].map((m) => m[1]);

describe("pnpm check", () => {
	it("runs lint, typecheck, unit tests, the web build and the route-tree diff in order, stopping at the first failure", () => {
		expect(pkg.scripts.check.split(" && ")).toEqual([
			"pnpm lint",
			"pnpm typecheck",
			"pnpm test",
			"pnpm --filter @focus/web build",
			"git diff --exit-code apps/web/src/routeTree.gen.ts",
		]);
	});

	it("checks with Biome without writing", () => {
		expect(pkg.scripts.lint).toBe("biome check");
	});

	it("is not the formatter any more: pnpm fix runs Biome with write", () => {
		expect(pkg.scripts.fix).toBe("biome check --write .");
	});
});

describe("ci.yml", () => {
	it("has the ci job run exactly the install and pnpm check", () => {
		const runs = [...job("ci").matchAll(/^\s+(?:- )?run: (.+)$/gm)].map(
			(m) => m[1],
		);
		expect(runs).toEqual(["pnpm install --frozen-lockfile", "pnpm check"]);
	});

	it("has ci-ok need every other job and run even after a failure", () => {
		const block = job("ci-ok");
		const needs = block.match(/^ {4}needs: \[(.*)\]\s*$/m);
		expect(needs, "ci-ok needs").not.toBeNull();
		const listed = needs?.[1].split(",").map((s) => s.trim());
		expect(new Set(listed)).toEqual(
			new Set(jobIds.filter((id) => id !== "ci-ok")),
		);
		expect(block).toMatch(/^ {4}if: always\(\)\s*$/m);
	});

	it("hands ci-ok the results of the jobs it needs", () => {
		const block = job("ci-ok");
		expect(block).toMatch(/NEEDS: \$\{\{ toJSON\(needs\) \}\}/);
		expect(block).toContain("run: node scripts/ci-ok.mjs");
	});
});

describe("scripts/ci-ok.mjs", () => {
	const run = (needs: Record<string, { result: string }>) =>
		spawnSync("node", [join(root, "scripts/ci-ok.mjs")], {
			env: { ...process.env, NEEDS: JSON.stringify(needs) },
			encoding: "utf8",
		});

	it("passes when every needed job succeeded", () => {
		expect(run({ ci: { result: "success" } }).status).toBe(0);
	});

	it("fails when a needed job failed, as on a lint or test failure", () => {
		expect(run({ ci: { result: "failure" } }).status).toBe(1);
	});

	it("fails when a needed job was cancelled", () => {
		expect(run({ ci: { result: "cancelled" } }).status).toBe(1);
	});

	it("fails when a needed job was skipped", () => {
		expect(run({ ci: { result: "skipped" } }).status).toBe(1);
	});

	it("fails when one of several needed jobs did not succeed", () => {
		const needs = { a: { result: "success" }, b: { result: "failure" } };
		expect(run(needs).status).toBe(1);
	});

	it("fails when it is given no jobs", () => {
		expect(run({}).status).toBe(1);
	});

	it("fails when it is given nothing to read", () => {
		const r = spawnSync("node", [join(root, "scripts/ci-ok.mjs")], {
			env: { ...process.env, NEEDS: "" },
			encoding: "utf8",
		});
		expect(r.status).toBe(1);
	});
});

describe("agent docs", () => {
	it("makes CLAUDE.md just an import of AGENTS.md", () => {
		expect(read("CLAUDE.md").trim()).toBe("@AGENTS.md");
	});

	it.each([
		"Checks",
		"Escalating",
		"Standards",
		"Merging",
		"Working a ticket",
		"Agent skills",
	])("gives AGENTS.md a %s section", (heading) => {
		expect(read("AGENTS.md")).toMatch(new RegExp(`^## ${heading}$`, "m"));
	});

	// The Merging section arrived with auto-merge (#44); automerge.test.ts checks what it says.
	it("tells agents to run pnpm check and to escalate with labels", () => {
		const agents = read("AGENTS.md");
		expect(agents).toContain("`pnpm check`");
		expect(agents).toContain("`pnpm fix`");
		expect(agents).toContain("`ready-for-human`");
		expect(agents).toContain("`needs-info`");
		expect(agents).toContain("two honest attempts");
		expect(agents).toContain("CODING_STANDARDS.md");
	});

	it.each([
		"### Issue tracker",
		"### Triage labels",
		"### Domain docs",
	])("moves the %s agent skills entry into AGENTS.md", (heading) => {
		expect(read("AGENTS.md")).toContain(heading);
	});

	it.each([
		["floating runtime deps", "`pnpm.overrides`"],
		["floating runtime deps", "pnpm --prod deploy"],
		["floating runtime deps", "docs/deployment.md"],
		["auth and schema drift", "`better-auth`"],
		["schema changes without migrations", "packages/core/src/db"],
		["schema changes without migrations", "packages/core/drizzle"],
		["authorization gaps", "apps/api/src/routes"],
		["authorization gaps", "authenticated user"],
		["domain terms", "`GLOSSARY.md`"],
		["domain terms", "`docs/adr/`"],
		["severity", "[P1]"],
	])("keeps the old Code review rule on %s (%s)", (_rule, text) => {
		expect(read("CODING_STANDARDS.md")).toContain(text);
	});

	it.each([
		"Words",
		"Tests",
		"Gates",
		"Commits and pull requests",
	])("gives CODING_STANDARDS.md a %s section", (heading) => {
		expect(read("CODING_STANDARDS.md")).toMatch(
			new RegExp(`^## ${heading}$`, "m"),
		);
	});

	it.each([
		"it.skip",
		"describe.skip",
		"test.skip",
		".todo",
		".only",
		"test.fixme",
		"`biome.json`",
		"`tsconfig*.json`",
		"hold path",
		"very strong reason",
		"/domain-modeling",
		"waitForTimeout",
	])("states %s in CODING_STANDARDS.md", (text) => {
		expect(read("CODING_STANDARDS.md")).toContain(text);
	});

	it("has the pull request template ask for each part", () => {
		const t = read(".github/pull_request_template.md");
		expect(t).toMatch(/^## Summary$/m);
		expect(t).toContain("Closes #");
		expect(t).toMatch(/^## Acceptance criteria$/m);
		expect(t).toMatch(/^## Not covered$/m);
		expect(t).toMatch(/^## How it was verified$/m);
	});
});

describe("the factory merge path ADR", () => {
	const file = readdirSync(join(root, "docs/adr")).find((f) =>
		f.endsWith("-factory-merge-path.md"),
	);
	const adr = file ? read(`docs/adr/${file}`) : "";

	it("is a numbered ADR file in docs/adr", () => {
		expect(file).toBeDefined();
	});

	it("is Accepted and says which ADR 0002 sections it amends", () => {
		expect(adr).toMatch(/^## Status$/m);
		expect(adr).toContain("Accepted");
		expect(adr).toContain("ADR 0002");
		expect(adr).toContain("§1");
		expect(adr).toContain("§8");
	});

	it("records the decisions: pnpm check, ci-ok, rolo-rev, hold paths, the ruleset, the deploy", () => {
		expect(adr).toMatch(/^## Context$/m);
		expect(adr).toMatch(/^## Decision$/m);
		expect(adr).toMatch(/^## Alternatives rejected$/m);
		expect(adr).toContain("`pnpm check`");
		expect(adr).toContain("`ci-ok`");
		expect(adr).toContain("rolo-rev");
		expect(adr).toContain("hold path");
		expect(adr).toContain("`ready-for-human`");
		expect(adr).toContain("ruleset");
		expect(adr).toContain("`pnpm komodo:deploy`");
		expect(adr).toMatch(/justfile/);
	});

	it("is linked from ADR 0002's Status", () => {
		const adr2 = read("docs/adr/0002-reliability-gates.md");
		const num = file?.slice(0, 4);
		expect(adr2).toContain(`Amended by ADR ${num}`);
	});
});

describe("callers of the old pnpm check", () => {
	it("has the run-gates skill run pnpm check and mention pnpm fix", () => {
		const skill = read(".claude/skills/run-gates/SKILL.md");
		expect(skill).toContain("`pnpm check`");
		expect(skill).toContain("`pnpm fix`");
	});

	it("lets the Claude workflow run both pnpm fix and pnpm check", () => {
		const wf = read(".github/workflows/claude.yml");
		expect(wf).toContain("Bash(pnpm fix)");
		expect(wf).toContain("Bash(pnpm check)");
	});
});

describe("the Claude PR review prompt", () => {
	const wf = read(".github/workflows/claude-code-review.yml");
	const prompt = wf.slice(wf.indexOf("prompt: |"), wf.indexOf("claude_args:"));
	const flat = prompt.replace(/\s+/g, " ");
	const allowed = wf.match(/--allowedTools "([^"]*)"/);
	const tools = (allowed?.[1] ?? "").split(",");
	const prNumber = "${{ github.event.pull_request.number }}";
	const requestChanges = `Bash(gh pr review ${prNumber} --request-changes:*)`;

	it("reads AGENTS.md and CODING_STANDARDS.md", () => {
		expect(wf).toContain("AGENTS.md");
		expect(wf).toContain("CODING_STANDARDS.md");
	});

	it("no longer reads CLAUDE.md or its Code review section", () => {
		expect(wf).not.toContain("CLAUDE.md");
		expect(wf).not.toContain('"Code review"');
	});

	it("is named Claude Code Review, which auto-merge keys on", () => {
		expect(wf).toMatch(/^name: Claude Code Review$/m);
	});

	it("runs on opened, synchronize, ready_for_review and reopened", () => {
		const types = wf.match(/^ {4}types: \[(.*)\]\s*$/m);
		expect(types, "pull_request types").not.toBeNull();
		const listed = types?.[1].split(",").map((s) => s.trim());
		expect(new Set(listed)).toEqual(
			new Set(["opened", "synchronize", "ready_for_review", "reopened"]),
		);
	});

	it("cancels the review still running when a new push arrives", () => {
		expect(wf).toMatch(
			/^concurrency:\n {2}group: .*github\.event\.pull_request\.number.*\n {2}cancel-in-progress: true$/m,
		);
	});

	it("skips drafts and pull requests from forks", () => {
		expect(wf).toContain("github.event.pull_request.draft == false");
		expect(wf).toContain(
			"github.event.pull_request.head.repo.full_name == github.repository",
		);
	});

	it("keeps the OIDC check: id-token write, and no github_token to bypass it", () => {
		expect(wf).toMatch(/^ {6}id-token: write$/m);
		expect(wf).not.toContain("github_token");
	});

	it("allows only read tools, comments and request-changes on this pull request", () => {
		expect(allowed, "--allowedTools").not.toBeNull();
		expect(new Set(tools)).toEqual(
			new Set([
				"mcp__github_inline_comment__create_inline_comment",
				"Bash(gh pr comment:*)",
				"Bash(gh pr diff:*)",
				"Bash(gh pr view:*)",
				requestChanges,
				"Bash(gh issue view:*)",
				"Read",
				"Glob",
				"Grep",
			]),
		);
		expect(tools.filter((t) => t.includes("gh pr review"))).toEqual([
			requestChanges,
		]);
	});

	it("never approves: no approve in the tools, and the prompt says so", () => {
		expect(tools.join(",")).not.toMatch(/approve/i);
		expect(wf).not.toContain("--approve");
		expect(flat).toContain("Never approve");
	});

	it("reads the ADRs and the closed issue, and flags unmet acceptance criteria", () => {
		expect(flat).toContain("docs/adr/");
		expect(flat).not.toContain("docs/specs");
		expect(flat).toContain("gh issue view");
		expect(flat).toContain("acceptance criterion");
	});

	it("reviews only the lines the diff touches and does not repeat posted findings", () => {
		expect(flat).toContain("gh pr diff");
		expect(flat).toContain("gh pr view");
		expect(flat).toContain("--comments");
		expect(flat).toContain("do not repeat a finding");
	});

	it("tags inline findings [P0] or [P1] and ends with one summary comment", () => {
		expect(flat).toContain("mcp__github_inline_comment__create_inline_comment");
		expect(flat).toContain("[P0]");
		expect(flat).toContain("[P1]");
		expect(flat).toContain("gh pr comment");
	});

	it.each([
		[
			"a clean change gets a summary and no verdict",
			["No blocking issues found."],
		],
		[
			"P1 findings alone stay inline comments",
			["[P1]", "do not request changes for [P1] findings alone"],
		],
		["a P0 finding requests changes", ["[P0]", "at least one [P0] finding"]],
		[
			"a skipped or focused test requests changes even with a stated reason",
			[
				"`it.skip`",
				"`describe.skip`",
				"`test.skip`",
				"`.todo`",
				"`.only`",
				"`test.fixme`",
				"even when the pull request gives a reason",
			],
		],
		[
			"a deleted test or test file requests changes, read from the deleted lines",
			["a removed test file or test", "Deleted lines count"],
		],
		[
			"a loosened biome.json or tsconfig requests changes",
			["`biome.json`", "`tsconfig*.json`"],
		],
		[
			"a new push is reviewed again without repeating posted findings",
			["do not repeat a finding that is already posted"],
		],
	])("states the verdict rule: %s", (_row, phrases) => {
		for (const phrase of phrases) {
			expect(flat, phrase).toContain(phrase);
		}
		expect(flat).toContain(`gh pr review ${prNumber} --request-changes --body`);
	});

	it("is the only Claude workflow that reviews pull requests, replacing claude-review.yml", () => {
		expect(existsSync(join(root, ".github/workflows/claude-review.yml"))).toBe(
			false,
		);
		const reviewers = readdirSync(join(root, ".github/workflows")).filter(
			(f) =>
				f.endsWith(".yml") &&
				read(`.github/workflows/${f}`).includes("claude-code-action") &&
				/^ {2}pull_request:\s*$/m.test(read(`.github/workflows/${f}`)),
		);
		expect(reviewers).toEqual(["claude-code-review.yml"]);
	});

	it("describes the pull request review in AGENTS.md", () => {
		const agents = read("AGENTS.md");
		expect(agents).toContain("`Claude Code Review`");
		expect(agents).toContain("requests changes");
		expect(agents).toContain("never approves");
	});
});

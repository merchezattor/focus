import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Tests of .github/workflows/automerge.yml. The gate is a shell script, so these tests do not
// re-implement it: they cut the workflow's own env, HOLD_PATHS and shell functions out of the
// file and run them with bash, grep and jq, on fixture JSON in the shape the GitHub API returns.
// What needs a live repository (the merge itself) is pinned by reading the script's lines.

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const workflow = read(".github/workflows/automerge.yml");

/** The body of the first `key: |` block scalar, de-indented as YAML reads it. */
function blockScalar(yaml: string, key: string): string {
	const lines = yaml.split("\n");
	const start = lines.findIndex((l) =>
		new RegExp(`^\\s*${key}: \\|\\s*$`).test(l),
	);
	expect(start, `block scalar ${key}`).toBeGreaterThanOrEqual(0);
	const keyIndent = lines[start].search(/\S/);
	const body: string[] = [];
	for (const line of lines.slice(start + 1)) {
		if (line.trim() !== "" && line.search(/\S/) <= keyIndent) break;
		body.push(line);
	}
	const indent = Math.min(
		...body.filter((l) => l.trim() !== "").map((l) => l.search(/\S/)),
	);
	return body.map((l) => l.slice(indent)).join("\n");
}

const script = blockScalar(workflow, "run");

/** The definition of one shell function of the script: a one-liner, or up to the `}` at column 0. */
function fn(name: string): string {
	const lines = script.split("\n");
	const start = lines.findIndex((l) => l.startsWith(`${name}() {`));
	expect(start, `function ${name} in automerge.yml`).toBeGreaterThanOrEqual(0);
	if (lines[start].trimEnd().endsWith("}")) return lines[start];
	const end = lines.findIndex((l, i) => i > start && l === "}");
	expect(end, `end of function ${name}`).toBeGreaterThan(start);
	return lines.slice(start, end + 1).join("\n");
}

/** The workflow's top-level env: the settings the script reads. */
function workflowEnv(): Record<string, string> {
	const lines = workflow.split("\n");
	const start = lines.indexOf("env:");
	expect(start, "top-level env in automerge.yml").toBeGreaterThanOrEqual(0);
	const env: Record<string, string> = {};
	for (const line of lines.slice(start + 1)) {
		if (/^\S/.test(line)) break;
		const m = line.match(/^ {2}(\w+): (.+)$/);
		if (m && m[2] !== "|") env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
	}
	env.HOLD_PATHS = blockScalar(workflow, "HOLD_PATHS");
	return env;
}
const wfEnv = workflowEnv();

// The first lines of the script: a failure anywhere, including inside a `$(...)`, ends the job
// instead of reading as "no hold".
const PRELUDE = "set -euo pipefail\nshopt -s inherit_errexit";

/** Runs the named functions of the script, then `call`, as bash does in the job. */
function sh(
	names: string[],
	call: string,
	stdin = "",
	extraEnv: Record<string, string> = {},
) {
	const defs = names.map(fn).join("\n");
	return spawnSync("bash", ["-c", `${PRELUDE}\n${defs}\n${call}`], {
		input: stdin,
		encoding: "utf8",
		env: { PATH: process.env.PATH, ...wfEnv, ...extraEnv },
	});
}

/** The stdout of a run that succeeded. */
function out(r: ReturnType<typeof sh>): string {
	expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
	return r.stdout.trim();
}

const pages = (...p: unknown[][]) => p.map((x) => JSON.stringify(x)).join("\n");

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);

describe("automerge.yml triggers and wiring", () => {
	const ciName = read(".github/workflows/ci.yml").match(/^name: (.+)$/m)?.[1];
	const reviewName = read(".github/workflows/claude-code-review.yml").match(
		/^name: (.+)$/m,
	)?.[1];

	it("starts on workflow_dispatch with a required pr input", () => {
		expect(workflow).toMatch(
			/^ {2}workflow_dispatch:\n {4}inputs:\n {6}pr:\n(?: {8}.*\n)*? {8}required: true$/m,
		);
	});

	it("starts when CI or Claude Code Review completes, named as their workflow files name them", () => {
		expect(ciName).toBe("CI");
		expect(reviewName).toBe("Claude Code Review");
		expect(workflow).toMatch(
			new RegExp(
				`^ {2}workflow_run:\\n {4}workflows: \\[${ciName}, ${reviewName}\\]\\n {4}types: \\[completed\\]$`,
				"m",
			),
		);
		expect(wfEnv.CI_RUN).toBe(ciName);
		expect(wfEnv.BOT_RUN).toBe(reviewName);
	});

	it("judges the ci-ok job that ci.yml really has", () => {
		expect(read(".github/workflows/ci.yml")).toMatch(/^ {2}ci-ok:$/m);
		expect(script).toContain('.name == "ci-ok"');
	});

	it("names the reviewer, the bot and the hold labels", () => {
		expect(wfEnv.REVIEWER).toBe("rolo-rev");
		expect(wfEnv.BOT).toBe("claude[bot]");
		expect(wfEnv.HOLD_LABELS).toBe("ready-for-human needs-info");
	});

	it("runs the gate for a pull request's CI and review runs whatever their conclusion, and for dispatch only from main", () => {
		const cond = workflow.match(/^ {4}if: >-\n((?: {6}.*\n)+)/m)?.[1] ?? "";
		expect(cond).toContain("github.event_name == 'workflow_run'");
		expect(cond).toContain("github.event.workflow_run.event == 'pull_request'");
		expect(cond).toContain(
			"github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'",
		);
		// A red `ci-ok` must reach the gate to print its `Not merged` notice.
		expect(cond).not.toContain("conclusion");
	});

	it("takes every input through env, never by interpolating an expression into the script", () => {
		expect(script).not.toMatch(/\$\{\{/);
	});

	it("fails the job on any error, including inside $(...)", () => {
		expect(script.startsWith(PRELUDE.split("\n")[0])).toBe(true);
		expect(script).toContain(PRELUDE.split("\n")[1]);
	});

	it("gives the job only the permissions it needs", () => {
		const jobPerms = workflow.match(/^ {4}permissions:\n((?: {6}.*\n)+)/m)?.[1];
		expect(
			jobPerms
				?.trim()
				.split("\n")
				.map((l) => l.trim()),
		).toEqual([
			"contents: write",
			"pull-requests: write",
			"actions: read",
			"checks: read",
		]);
		expect(workflow).toMatch(/^permissions:\n {2}contents: read$/m);
	});

	it("keeps no advisory-jobs list", () => {
		// The bot is still called advisory; the list of advisory CI jobs is what focus has not got.
		expect(workflow).not.toMatch(/advisory-jobs|\$advisory|advisory CI jobs/);
	});

	it("holds with a Not merged notice", () => {
		const r = sh(["hold"], 'hold 7 "labelled needs-info"');
		expect(out(r)).toBe("::notice title=Not merged #7::labelled needs-info");
	});
});

describe("HOLD_PATHS, run by held_files as the job runs it", () => {
	const held = (paths: string[]) => {
		const r = sh(["held_files"], "held_files", `${paths.join("\n")}\n`);
		expect(r.status, r.stderr).toBe(0);
		return r.stdout.split("\n").filter(Boolean);
	};

	const heldPaths = [
		".github/workflows/ci.yml",
		".github/pull_request_template.md",
		"biome.json",
		"apps/web/biome.json",
		"tsconfig.base.json",
		"apps/web/tsconfig.json",
		"apps/web/tsconfig.app.json",
		"packages/core/tsconfig.build.json",
		"lefthook.yml",
		".claude/settings.json",
		".claude/skills/run-gates/SKILL.md",
		"scripts/ci-ok.mjs",
		"scripts/commit-msg.mjs",
		"playwright.config.ts",
		"apps/api/vitest.config.ts",
		"apps/web/vitest.config.ts",
		"packages/core/vitest.config.ts",
		"vitest.config.mts",
		"CODING_STANDARDS.md",
		"AGENTS.md",
		"CLAUDE.md",
		"package.json",
	];
	const notHeldPaths = [
		"apps/api/package.json",
		"apps/web/package.json",
		"packages/core/package.json",
		"apps/web/vite.config.ts",
		"apps/web/vitest.setup.ts",
		"apps/web/src/routes/index.tsx",
		"packages/core/scripts/migrate.mjs",
		"docs/adr/0007-factory-merge-path.md",
		"docs/agents/issue-tracker.md",
		"e2e/app.spec.ts",
		"apps/web/src/x.github/y",
		"apps/web/AGENTS.md",
		"packages/core/CLAUDE.md",
		"my-package.json",
		"apps/web/biome.json.md",
		"README.md",
		"GLOSSARY.md",
		"pnpm-lock.yaml",
	];

	it.each(heldPaths)("holds %s", (path) => {
		expect(held([path])).toEqual([path]);
	});

	it.each(notHeldPaths)("does not hold %s", (path) => {
		expect(held([path])).toEqual([]);
	});

	it("holds the root package.json but not a package's", () => {
		expect(held(["package.json", "apps/api/package.json"])).toEqual([
			"package.json",
		]);
	});

	it("holds every Vitest config file the repo has", () => {
		const r = spawnSync("git", ["ls-files", "--", "*vitest.config.*"], {
			cwd: root,
			encoding: "utf8",
		});
		const files = r.stdout.split("\n").filter(Boolean);
		// An empty list would make this test pass for nothing.
		expect(files).toEqual(
			expect.arrayContaining([
				"apps/api/vitest.config.ts",
				"apps/web/vitest.config.ts",
				"packages/core/vitest.config.ts",
			]),
		);
		expect(held(files).sort()).toEqual([...files].sort());
	});

	it("does not let a blank line in HOLD_PATHS hold every file", () => {
		const defs = fn("held_files");
		const r = spawnSync(
			"bash",
			["-c", `${PRELUDE}\n${defs}\nheld_files <<<'README.md'`],
			{
				encoding: "utf8",
				env: { PATH: process.env.PATH, HOLD_PATHS: "^AGENTS\\.md$\n\n  \n" },
			},
		);
		expect(r.status, r.stderr).toBe(0);
		expect(r.stdout).toBe("");
	});

	it("names a rename's old path as well as its new one", () => {
		const files = pages([
			{
				filename: "docs/biome-notes.json",
				previous_filename: "biome.json",
				status: "renamed",
			},
			{ filename: "README.md", status: "modified" },
			{
				filename: ".github/workflows/new.yml",
				previous_filename: "docs/old.yml",
				status: "renamed",
			},
		]);
		const r = sh(
			["changed_paths", "held_files"],
			"changed_paths | held_files | sort -u",
			files,
		);
		expect(out(r).split("\n")).toEqual([
			".github/workflows/new.yml",
			"biome.json",
		]);
	});

	it("reads the changed paths of every page of a long file list", () => {
		const r = sh(
			["changed_paths", "held_files"],
			"changed_paths | held_files",
			pages([{ filename: "README.md" }], [{ filename: "AGENTS.md" }]),
		);
		expect(out(r)).toBe("AGENTS.md");
	});

	it("names the held files in its hold notice", () => {
		expect(script).toMatch(
			/hold "\$pr" "changes gate files \(\$\(tr '\\n' ' ' <<<"\$held"\)\)/,
		);
	});
});

describe("Vitest config that HOLD_PATHS cannot see", () => {
	const tracked = (glob: string) =>
		spawnSync("git", ["ls-files", "--", glob], { cwd: root, encoding: "utf8" })
			.stdout.split("\n")
			.filter(Boolean);

	it("is not hiding in a vite.config.* test block, which is not held", () => {
		const configs = tracked("*vite.config.*").filter(
			(f) => !f.includes("vitest.config."),
		);
		expect(configs).toContain("apps/web/vite.config.ts");
		for (const file of configs) {
			expect(
				read(file),
				`${file} configures Vitest, but only vitest.config.* is a hold path: move the test block to a vitest.config.*`,
			).not.toMatch(/\btest\s*:/);
		}
	});

	it("is not in a vitest.workspace.* file, which Vitest 4 ignores and is not held", () => {
		expect(tracked("*vitest.workspace.*")).toEqual([]);
	});
});

describe("AGENTS.md Merging and HOLD_PATHS name the same paths", () => {
	const merging = () => {
		const agents = read("AGENTS.md");
		const start = agents.search(/^## Merging$/m);
		expect(start, "AGENTS.md has a Merging section").toBeGreaterThanOrEqual(0);
		const end = agents.indexOf("\n## ", start + 1);
		return agents.slice(start, end === -1 ? undefined : end);
	};
	// A hold path is a bullet that is one code span: `**/` means at any depth, a trailing `/` a
	// directory and `*` a wildcard.
	const documented = () =>
		[...merging().matchAll(/^- `([^`]+)`(?: \(.*\))?$/gm)].map((m) => m[1]);
	const sample = (entry: string) => {
		const base = entry.replace(/^\*\*\//, "");
		const path = (base.endsWith("/") ? `${base}x` : base).replace(/\*/g, "app");
		return {
			atAnyDepth: entry.startsWith("**/"),
			root: path,
			deep: `apps/web/${path}`,
		};
	};
	const patterns = () =>
		wfEnv.HOLD_PATHS.split("\n").filter((l) => l.trim() !== "");
	const held = (paths: string[]) =>
		sh(["held_files"], "held_files", `${paths.join("\n")}\n`)
			.stdout.split("\n")
			.filter(Boolean);

	it("lists as many paths as the workflow has patterns", () => {
		expect(documented()).toHaveLength(patterns().length);
	});

	it("is held by the workflow for every path it lists, at any depth only where it says so", () => {
		for (const entry of documented()) {
			const s = sample(entry);
			expect(held([s.root]), `${entry} is a hold path in AGENTS.md`).toEqual([
				s.root,
			]);
			expect(held([s.deep]).length > 0, `${entry} at depth`).toBe(s.atAnyDepth);
		}
	});

	it("documents every pattern of the workflow", () => {
		const all = documented().flatMap((e) => {
			const s = sample(e);
			return [s.root, s.deep];
		});
		for (const pattern of patterns()) {
			const r = spawnSync("grep", ["-E", "-e", pattern], {
				input: `${all.join("\n")}\n`,
				encoding: "utf8",
			});
			expect(r.status, `${pattern} matches no path AGENTS.md lists`).toBe(0);
		}
	});

	it("explains what auto-merge needs, what holds it and how deploy follows", () => {
		const text = merging().replace(/\s+/g, " ");
		for (const phrase of [
			".github/workflows/automerge.yml",
			"`ci-ok`",
			"`rolo-rev`",
			"`claude[bot]`",
			"`ready-for-human`",
			"`needs-info`",
			"changes requested",
			"`HOLD_PATHS`",
			"very strong reason",
			"`pnpm komodo:deploy`",
		]) {
			expect(text, phrase).toContain(phrase);
		}
	});
});

describe("state_hold", () => {
	const view = (over: Record<string, unknown> = {}) =>
		JSON.stringify({
			state: "OPEN",
			isDraft: false,
			baseRefName: "main",
			headRefOid: HEAD,
			isCrossRepository: false,
			labels: [],
			...over,
		});
	const hold = (over: Record<string, unknown> = {}) =>
		out(sh(["state_hold"], "state_hold", view(over)));

	it("passes an open, ready pull request into main from this repo", () => {
		expect(hold()).toBe("");
	});

	it("holds a closed or merged pull request", () => {
		expect(hold({ state: "CLOSED" })).toBe("not open");
		expect(hold({ state: "MERGED" })).toBe("not open");
	});

	it("holds a draft", () => {
		expect(hold({ isDraft: true })).toBe("draft");
	});

	it("holds a pull request whose base is not main", () => {
		expect(hold({ baseRefName: "release" })).toBe("base is not main");
	});

	it("holds a pull request from a fork", () => {
		expect(hold({ isCrossRepository: true })).toBe("from a fork");
	});

	it.each([
		"ready-for-human",
		"needs-info",
	])("holds a pull request labelled %s", (label) => {
		expect(hold({ labels: [{ name: "bug" }, { name: label }] })).toBe(
			`labelled ${label}`,
		);
	});

	it("passes a pull request with other labels", () => {
		expect(
			hold({ labels: [{ name: "ready-for-agent" }, { name: "bug" }] }),
		).toBe("");
	});

	it("fails, rather than passes, on output that is not JSON", () => {
		expect(sh(["state_hold"], "state_hold", "nope").status).not.toBe(0);
	});
});

describe("review_hold", () => {
	const review = (
		login: string,
		state: string,
		commit: string,
		minute: number,
	) => ({
		user: { login },
		state,
		commit_id: commit,
		submitted_at: `2026-12-21T10:${String(minute).padStart(2, "0")}:00Z`,
	});
	const hold = (input: unknown[][], sha = HEAD) =>
		out(sh(["review_hold"], `review_hold ${sha}`, pages(...input)));
	const noApproval = `no rolo-rev approval on ${HEAD}`;

	it("passes when rolo-rev approved the head commit", () => {
		expect(hold([[review("rolo-rev", "APPROVED", HEAD, 1)]])).toBe("");
	});

	it("holds when rolo-rev approved only an older commit", () => {
		expect(hold([[review("rolo-rev", "APPROVED", OLD, 1)]])).toBe(noApproval);
	});

	it("passes once rolo-rev approves the new head after approving the old one", () => {
		expect(
			hold([
				[
					review("rolo-rev", "APPROVED", OLD, 1),
					review("rolo-rev", "APPROVED", HEAD, 2),
				],
			]),
		).toBe("");
	});

	it("holds a pull request nobody has reviewed", () => {
		expect(hold([[]])).toBe(noApproval);
	});

	it("holds when somebody else approved the head commit but rolo-rev did not", () => {
		expect(hold([[review("alice", "APPROVED", HEAD, 1)]])).toBe(noApproval);
	});

	it("does not count the bot as the reviewer", () => {
		expect(hold([[review("claude[bot]", "APPROVED", HEAD, 1)]])).toBe(
			noApproval,
		);
	});

	it("holds when rolo-rev requested changes", () => {
		expect(hold([[review("rolo-rev", "CHANGES_REQUESTED", HEAD, 1)]])).toBe(
			"changes requested",
		);
	});

	it("holds when a person requested changes, even on an older commit", () => {
		expect(
			hold([
				[
					review("rolo-rev", "APPROVED", HEAD, 2),
					review("alice", "CHANGES_REQUESTED", OLD, 1),
				],
			]),
		).toBe("changes requested");
	});

	it("counts only a reviewer's latest decisive review: a later approval clears their request", () => {
		expect(
			hold([
				[
					review("alice", "CHANGES_REQUESTED", OLD, 1),
					review("alice", "APPROVED", HEAD, 3),
					review("rolo-rev", "APPROVED", HEAD, 2),
				],
			]),
		).toBe("");
	});

	it("lets a later request for changes override rolo-rev's own earlier approval", () => {
		expect(
			hold([
				[
					review("rolo-rev", "APPROVED", HEAD, 1),
					review("rolo-rev", "CHANGES_REQUESTED", HEAD, 2),
				],
			]),
		).toBe("changes requested");
	});

	it("does not hold for a dismissed request for changes", () => {
		expect(
			hold([
				[
					review("alice", "DISMISSED", OLD, 1),
					review("rolo-rev", "APPROVED", HEAD, 2),
				],
			]),
		).toBe("");
	});

	it("does not let a later comment erase an approval", () => {
		expect(
			hold([
				[
					review("rolo-rev", "APPROVED", HEAD, 1),
					review("rolo-rev", "COMMENTED", HEAD, 2),
				],
			]),
		).toBe("");
	});

	it("holds when the bot requested changes on the head commit", () => {
		expect(
			hold([
				[
					review("rolo-rev", "APPROVED", HEAD, 1),
					review("claude[bot]", "CHANGES_REQUESTED", HEAD, 2),
				],
			]),
		).toBe("changes requested");
	});

	it("ignores the bot's request for changes on an older commit", () => {
		expect(
			hold([
				[
					review("claude[bot]", "CHANGES_REQUESTED", OLD, 1),
					review("rolo-rev", "APPROVED", HEAD, 2),
				],
			]),
		).toBe("");
	});

	it("reads reviews from every page", () => {
		expect(
			hold([
				[review("claude[bot]", "CHANGES_REQUESTED", OLD, 1)],
				[review("rolo-rev", "APPROVED", HEAD, 2)],
			]),
		).toBe("");
		expect(
			hold([
				[review("rolo-rev", "APPROVED", HEAD, 1)],
				[review("alice", "CHANGES_REQUESTED", HEAD, 2)],
			]),
		).toBe("changes requested");
	});

	it("ends the job, rather than reading as no hold, on output that is not JSON", () => {
		const r = sh(
			["review_hold"],
			'reason=$(review_hold abc); echo "went on: [$reason]"',
			"not json",
		);
		expect(r.status).not.toBe(0);
		expect(r.stdout).not.toContain("went on");
	});
});

describe("CI runs", () => {
	const run = (
		id: number,
		status: string,
		conclusion: string | null,
		name = "CI",
	) => ({
		id,
		name,
		status,
		conclusion,
		head_sha: HEAD,
		event: "pull_request",
	});
	const runsHold = (runs: unknown[]) =>
		out(sh(["ci_runs_hold"], `ci_runs_hold ${HEAD}`, JSON.stringify(runs)));
	const ids = (runs: unknown[]) =>
		out(sh(["ci_run_ids"], "ci_run_ids", JSON.stringify(runs)));
	const jobs = (...j: [string, string][]) =>
		JSON.stringify(j.map(([name, conclusion]) => ({ name, conclusion })));
	const okHold = (input: string) =>
		out(sh(["ci_ok_hold"], `ci_ok_hold ${HEAD}`, input));

	it("holds when CI has not run on the head commit", () => {
		expect(runsHold([])).toBe(`CI has not run on ${HEAD}`);
	});

	it("holds when only another workflow has run", () => {
		expect(
			runsHold([run(1, "completed", "success", "Claude Code Review")]),
		).toBe(`CI has not run on ${HEAD}`);
	});

	it.each([
		"queued",
		"in_progress",
		"waiting",
	])("holds while a CI run is %s", (status) => {
		expect(runsHold([run(1, status, null)])).toBe(
			`a CI run on ${HEAD} is unfinished`,
		);
	});

	it("holds while one of two CI runs is unfinished", () => {
		expect(
			runsHold([run(1, "completed", "success"), run(2, "in_progress", null)]),
		).toBe(`a CI run on ${HEAD} is unfinished`);
	});

	it("passes completed CI runs, whatever they concluded: ci-ok decides", () => {
		expect(runsHold([run(1, "completed", "failure")])).toBe("");
		expect(runsHold([run(1, "completed", "success")])).toBe("");
	});

	it("lists the ids of the CI runs only", () => {
		expect(
			ids([
				run(1, "completed", "success"),
				run(2, "completed", "success", "Claude Code Review"),
				run(3, "completed", "failure"),
			]).split("\n"),
		).toEqual(["1", "3"]);
	});

	it("passes when the ci-ok job succeeded", () => {
		expect(okHold(jobs(["ci", "success"], ["ci-ok", "success"]))).toBe("");
	});

	it("holds when ci-ok failed because a job did", () => {
		expect(okHold(jobs(["ci", "failure"], ["ci-ok", "failure"]))).toBe(
			`ci-ok did not pass on ${HEAD}`,
		);
	});

	it.each([
		"failure",
		"cancelled",
		"skipped",
	])("holds when ci-ok was %s", (conclusion) => {
		expect(okHold(jobs(["ci", "success"], ["ci-ok", conclusion]))).toBe(
			`ci-ok did not pass on ${HEAD}`,
		);
	});

	it("holds when the run has no ci-ok job at all", () => {
		expect(okHold(jobs(["ci", "success"]))).toBe(
			`ci-ok did not pass on ${HEAD}`,
		);
		expect(okHold("[]")).toBe(`ci-ok did not pass on ${HEAD}`);
	});

	it("does not take another job's success for ci-ok", () => {
		expect(okHold(jobs(["ci", "success"], ["ci-ok-extra", "success"]))).toBe(
			`ci-ok did not pass on ${HEAD}`,
		);
	});
});

describe("the bot's run and checks", () => {
	const run = (
		id: number,
		status: string,
		conclusion: string | null,
		name = "Claude Code Review",
	) => ({ id, name, status, conclusion });
	const botHold = (runs: unknown[]) =>
		out(sh(["bot_run_hold"], `bot_run_hold ${HEAD}`, JSON.stringify(runs)));
	const botIds = (runs: unknown[]) =>
		out(sh(["bot_run_ids"], "bot_run_ids", JSON.stringify(runs)));

	it.each([
		"queued",
		"in_progress",
		"waiting",
		"pending",
	])("holds while the bot's run is %s", (status) => {
		expect(botHold([run(1, status, null)])).toBe(
			`the claude[bot] review is running on ${HEAD}`,
		);
	});

	it("passes when the bot's run succeeded", () => {
		expect(botHold([run(1, "completed", "success")])).toBe("");
	});

	it.each([
		"failure",
		"timed_out",
		"cancelled",
	])("ignores a bot run that ended with %s", (conclusion) => {
		expect(botHold([run(1, "completed", conclusion)])).toBe("");
	});

	it("passes when the bot never ran", () => {
		expect(botHold([])).toBe("");
	});

	it("does not wait for a run of another workflow", () => {
		expect(botHold([run(1, "in_progress", null, "Something else")])).toBe("");
	});

	it("lists the ids of the bot's runs that did not succeed", () => {
		expect(
			botIds([
				run(1, "completed", "success"),
				run(2, "completed", "failure"),
				run(3, "completed", "timed_out"),
				run(4, "completed", "failure", "CI"),
			]).split("\n"),
		).toEqual(["2", "3"]);
	});
});

describe("failed checks", () => {
	const check = (
		id: number,
		name: string,
		status: string,
		conclusion: string | null,
	) => ({ id, name, status, conclusion });
	// gh api --paginate prints one `{ total_count, check_runs }` object per page.
	const asPages = (...p: unknown[][]) =>
		p
			.map((c) => JSON.stringify({ total_count: c.length, check_runs: c }))
			.join("\n");
	const list = (...p: unknown[][]) =>
		out(sh(["failed_checks"], "failed_checks", asPages(...p)));

	it.each([
		"failure",
		"timed_out",
		"cancelled",
		"action_required",
		"startup_failure",
	])("lists a completed check that %s", (conclusion) => {
		expect(list([check(7, "e2e", "completed", conclusion)])).toBe("7\te2e");
	});

	it.each([
		"success",
		"neutral",
		"skipped",
	])("passes a check that is %s", (conclusion) => {
		expect(list([check(7, "e2e", "completed", conclusion)])).toBe("");
	});

	it("passes a check that has not completed", () => {
		expect(list([check(7, "e2e", "in_progress", null)])).toBe("");
	});

	it("never counts the automerge job's own check", () => {
		expect(list([check(7, "automerge", "completed", "failure")])).toBe("");
	});

	it("reads every page", () => {
		expect(
			list(
				[check(1, "ci", "completed", "success")],
				[check(2, "lint", "completed", "failure")],
			),
		).toBe("2\tlint");
	});

	const bad = (botchecks: string, tsv: string) =>
		out(sh(["bad_checks"], `bad_checks '${botchecks}'`, tsv));

	it("names the failed checks that are not the bot's", () => {
		expect(bad("", "1\tci\n2\te2e\n").split("\n")).toEqual(["ci", "e2e"]);
	});

	it("skips a failed check whose id is one of the bot's check runs", () => {
		expect(bad("11\n", "11\treview\n12\tci\n")).toBe("ci");
	});

	it("skips the bot's check by id, so another workflow's job of the same name still holds", () => {
		expect(bad("11\n", "99\treview\n")).toBe("review");
	});

	it("matches a whole id, not part of one", () => {
		expect(bad("111\n", "11\tci\n")).toBe("ci");
	});

	it("passes when nothing failed", () => {
		expect(bad("", "")).toBe("");
	});
});

describe("the gate's order and merge", () => {
	const at = (needle: string) => {
		const i = script.indexOf(needle);
		expect(i, `${needle} in the script`).toBeGreaterThanOrEqual(0);
		return i;
	};

	// The text of gate() alone, so a function that is defined but never called does not pass.
	const gateBody = script.slice(script.indexOf("gate() {"));

	it("calls every decision function inside gate(), and holds with the reason", () => {
		expect(script).toContain("gate() {");
		for (const name of [
			"state_hold",
			"changed_paths",
			"held_files",
			"review_hold",
			"ci_runs_hold",
			"ci_run_ids",
			"ci_ok_hold",
			"bot_run_hold",
			"bot_run_ids",
			"failed_checks",
			"bad_checks",
		]) {
			expect(gateBody, `gate() calls ${name}`).toContain(name);
		}
		expect(script).toContain('hold "$pr" "failed checks: ');
		expect(script).toContain('hold "$pr" "merge conflict"');
		expect(script).toContain('hold "$pr" "mergeability still unknown"');
	});

	it("checks state and labels, then gate files, reviews, CI, the bot, other checks and mergeability, in that order", () => {
		const positions = [
			"state_hold",
			"changed_paths",
			"held_files",
			"review_hold",
			"ci_runs_hold",
			"ci_ok_hold",
			"bot_run_hold",
			"failed_checks",
			"MERGEABLE",
			"gh pr merge",
		].map((n) => {
			const i = gateBody.indexOf(n);
			expect(i, n).toBeGreaterThanOrEqual(0);
			return i;
		});
		expect([...positions].sort((a, b) => a - b)).toEqual(positions);
	});

	it("merges with a merge commit, deletes the branch, and refuses if a commit landed after the checks", () => {
		expect(script).toContain(
			'gh pr merge "$pr" -R "$REPO" --merge --delete-branch --match-head-commit "$sha"',
		);
		expect(at("MERGEABLE")).toBeLessThan(at("gh pr merge"));
		expect(at('hold "$pr" "merge conflict"')).toBeLessThan(at("gh pr merge"));
	});

	it("takes the head commit from the pull request it is judging, once", () => {
		expect(script.match(/sha=\$\(jq -r \.headRefOid/g)).toHaveLength(1);
	});

	it("looks only at pull_request runs on the head commit", () => {
		expect(script).toContain("head_sha=$sha&event=pull_request");
	});

	it("says it merged, with the notice, after the merge", () => {
		expect(at("gh pr merge")).toBeLessThan(
			at("::notice title=Merged #$pr::$sha"),
		);
	});
});

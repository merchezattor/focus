import { spawnSync } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const script = join(root, "scripts/commit-msg.mjs");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const SCISSORS = "# ------------------------ >8 ------------------------";

// git's own template for a message being edited, as written when the editor opens.
const TEMPLATE = `
# Please enter the commit message for your changes. Lines starting
# with '#' will be ignored, and an empty message aborts the commit.
#
# On branch main
`;

/** The environment of a test git: nothing from the developer's or the CI runner's setup. */
function sealedEnv(): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = {};
	for (const [key, value] of Object.entries(process.env)) {
		if (!key.startsWith("GIT_")) env[key] = value;
	}
	return {
		...env,
		GIT_CONFIG_GLOBAL: "/dev/null",
		GIT_CONFIG_NOSYSTEM: "1",
		GIT_EDITOR: "true",
		GIT_TERMINAL_PROMPT: "0",
	};
}

const dirs: string[] = [];
afterEach(() => {
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

// Under node_modules (gitignored), so a test that dies early leaves nothing for git or Biome to see.
const scratch = join(root, "node_modules/.cache/commit-msg-test");

function tempDir(): string {
	mkdirSync(scratch, { recursive: true });
	const dir = mkdtempSync(join(scratch, "t-"));
	dirs.push(dir);
	return dir;
}

function git(cwd: string, ...args: string[]) {
	return spawnSync(
		"git",
		[
			"-c",
			"user.name=Test",
			"-c",
			"user.email=test@example.com",
			"-c",
			"commit.gpgsign=false",
			...args,
		],
		{ cwd, env: sealedEnv(), encoding: "utf8" },
	);
}

function mustGit(cwd: string, ...args: string[]): string {
	const r = git(cwd, ...args);
	expect(r.status, `git ${args.join(" ")}: ${r.stderr}`).toBe(0);
	return r.stdout;
}

function repo(): string {
	const dir = emptyRepo();
	const hooks = join(dir, ".hook-bin");
	mkdirSync(hooks);
	const hook = join(hooks, "commit-msg");
	writeFileSync(
		hook,
		`#!/bin/sh\nexec "${process.execPath}" "${script}" "$1"\n`,
	);
	chmodSync(hook, 0o755);
	mustGit(dir, "config", "core.hooksPath", hooks);
	// A hook git ignores would let every "refused" test fail and every "accepted" one pass for
	// nothing, so prove here that git runs it.
	const probe = git(
		dir,
		"hook",
		"run",
		"--ignore-missing",
		"commit-msg",
		"--",
		"/nonexistent",
	);
	expect(
		probe.status,
		`git did not run the commit-msg hook: ${probe.stderr}`,
	).toBe(1);
	return dir;
}

// The script asks git whether a merge is under way, and git looks in the repo around its cwd.
// A bare scratch dir sits inside this checkout, so it would read this checkout's MERGE_HEAD.
function emptyRepo(): string {
	const dir = tempDir();
	mustGit(dir, "init", "-q", "-b", "main");
	return dir;
}

function check(message: string, cwd = emptyRepo()) {
	const file = join(tempDir(), "COMMIT_EDITMSG");
	writeFileSync(file, message);
	return spawnSync("node", [script, file], {
		cwd,
		env: sealedEnv(),
		encoding: "utf8",
	});
}

function repoWithCommit(): string {
	const dir = repo();
	writeFileSync(join(dir, "a.txt"), "a\n");
	mustGit(dir, "add", "a.txt");
	mustGit(dir, "commit", "-q", "-m", "Add a", "-m", "Because a is needed.");
	return dir;
}

const commitCount = (dir: string) =>
	git(dir, "rev-list", "--count", "HEAD").status === 0
		? Number(mustGit(dir, "rev-list", "--count", "HEAD"))
		: 0;

describe("scripts/commit-msg.mjs on a message file", () => {
	it("refuses a subject alone, naming the rule that the body says why", () => {
		const r = check("Add the hook\n");
		expect(r.status).toBe(1);
		expect(r.stderr).toContain("CODING_STANDARDS.md");
		expect(r.stderr).toContain("the body says why");
	});

	it("quotes a rule that CODING_STANDARDS.md really states", () => {
		const standards = read("CODING_STANDARDS.md").replace(/\s+/g, " ");
		expect(standards).toContain("The body says why");
	});

	it("accepts a subject, a blank line and a body paragraph", () => {
		const r = check("Add the hook\n\nBecause a commit needs its why.\n");
		expect(r.status).toBe(0);
	});

	it("refuses a body made only of trailers", () => {
		const r = check(
			"Add the hook\n\nSigned-off-by: A <a@example.com>\nCo-authored-by: B <b@example.com>\n",
		);
		expect(r.status).toBe(1);
		expect(r.stderr).toContain("the body says why");
	});

	it("refuses trailers whose value runs onto a whitespace-led continuation line", () => {
		const r = check(
			"Add the hook\n\nSigned-off-by: A <a@example.com>\n  and a long tail\n",
		);
		expect(r.status).toBe(1);
	});

	it("accepts a body paragraph followed by trailers", () => {
		const r = check(
			"Add the hook\n\nBecause a commit needs its why.\n\nCo-authored-by: B <b@example.com>\n",
		);
		expect(r.status).toBe(0);
	});

	it("refuses a subject followed only by comment lines", () => {
		expect(check(`Add the hook\n${TEMPLATE}`).status).toBe(1);
	});

	it("accepts a body that is followed by comment lines", () => {
		expect(check(`Add the hook\n\nBecause why.\n${TEMPLATE}`).status).toBe(0);
	});

	it("ignores everything from the scissors line down", () => {
		const diff = "diff --git a/x b/x\n+Because this looks like a body\n";
		expect(check(`Add the hook\n\n${SCISSORS}\n${diff}`).status).toBe(1);
	});

	it("keeps a first line that starts with # as the subject", () => {
		expect(check("#12 Fix it\n").status).toBe(1);
		expect(check("#12 Fix it\n\nBecause y.\n").status).toBe(0);
	});

	it("accepts fixup! and squash! subjects", () => {
		expect(check("fixup! Add the hook\n").status).toBe(0);
		expect(check("squash! Add the hook\n").status).toBe(0);
	});

	it("does not read a MERGE_HEAD of a repo outside the one it runs in", () => {
		const outer = emptyRepo();
		writeFileSync(join(outer, ".git/MERGE_HEAD"), `${"0".repeat(40)}\n`);
		const nested = join(outer, "nested");
		mkdirSync(nested);

		// With no repo of its own, the nested dir is mid-merge as far as git can tell.
		expect(check("Add the hook\n", nested).status).toBe(0);

		mustGit(nested, "init", "-q", "-b", "main");
		expect(check("Add the hook\n", nested).status).toBe(1);
	});

	it("refuses an empty message", () => {
		expect(check("").status).toBe(1);
	});

	it("refuses when the message file cannot be read", () => {
		const r = spawnSync("node", [script, join(tempDir(), "missing")], {
			env: sealedEnv(),
			encoding: "utf8",
		});
		expect(r.status).toBe(1);
		expect(r.stderr).toContain("commit-msg");
	});
});

describe("scripts/commit-msg.mjs as the hook of real git commits", () => {
	it("refuses a git commit -m with a subject only, and makes no commit", () => {
		const dir = repo();
		const r = git(dir, "commit", "--allow-empty", "-m", "Add x");
		expect(r.status, `${r.stdout}${r.stderr}`).not.toBe(0);
		expect(r.stderr).toContain("the body says why");
		expect(commitCount(dir)).toBe(0);
	});

	it("lets a git commit with a body through", () => {
		const dir = repo();
		mustGit(dir, "commit", "--allow-empty", "-m", "Add x", "-m", "Because y.");
		expect(mustGit(dir, "log", "-1", "--format=%b").trim()).toBe("Because y.");
	});

	it("refuses a subject followed only by git's template comments", () => {
		const dir = repo();
		const r = git(dir, "commit", "--allow-empty", "-e", "-m", "Add x");
		expect(r.status).not.toBe(0);
		expect(commitCount(dir)).toBe(0);
	});

	it("ignores the diff that git commit -v puts below the scissors line", () => {
		const dir = repo();
		writeFileSync(join(dir, "b.txt"), "Because this looks like a body\n");
		mustGit(dir, "add", "b.txt");
		const r = git(dir, "commit", "-v", "-e", "-m", "Add b");
		expect(r.status).not.toBe(0);
		expect(commitCount(dir)).toBe(0);
	});

	it("lets git's own merge commit through", () => {
		const dir = repoWithCommit();
		mustGit(dir, "switch", "-q", "-c", "side");
		writeFileSync(join(dir, "side.txt"), "side\n");
		mustGit(dir, "add", "side.txt");
		mustGit(dir, "commit", "-q", "-m", "Add side", "-m", "Because side.");
		mustGit(dir, "switch", "-q", "main");
		writeFileSync(join(dir, "main.txt"), "main\n");
		mustGit(dir, "add", "main.txt");
		mustGit(dir, "commit", "-q", "-m", "Add main", "-m", "Because main.");

		mustGit(dir, "merge", "--no-ff", "--no-edit", "side");

		const parents = mustGit(dir, "log", "-1", "--format=%P").trim().split(" ");
		expect(parents).toHaveLength(2);
	});

	it("lets a merge commit made after resolving a conflict through", () => {
		const dir = repoWithCommit();
		mustGit(dir, "switch", "-q", "-c", "side");
		writeFileSync(join(dir, "a.txt"), "side\n");
		mustGit(dir, "commit", "-q", "-a", "-m", "Side a", "-m", "Because side.");
		mustGit(dir, "switch", "-q", "main");
		writeFileSync(join(dir, "a.txt"), "main\n");
		mustGit(dir, "commit", "-q", "-a", "-m", "Main a", "-m", "Because main.");

		expect(git(dir, "merge", "--no-edit", "side").status).not.toBe(0);
		writeFileSync(join(dir, "a.txt"), "both\n");
		mustGit(dir, "add", "a.txt");
		mustGit(dir, "commit", "--no-edit");

		const parents = mustGit(dir, "log", "-1", "--format=%P").trim().split(" ");
		expect(parents).toHaveLength(2);
	});

	it("lets git commit --fixup through", () => {
		const dir = repoWithCommit();
		mustGit(dir, "commit", "--allow-empty", "--fixup=HEAD");
		expect(mustGit(dir, "log", "-1", "--format=%s")).toMatch(/^fixup! /);
	});

	it("lets git commit --squash through", () => {
		const dir = repoWithCommit();
		mustGit(dir, "commit", "--allow-empty", "--squash=HEAD");
		expect(mustGit(dir, "log", "-1", "--format=%s")).toMatch(/^squash! /);
	});
});

describe("the commit-msg hook in this repo", () => {
	const lefthook = join(root, "node_modules/.bin/lefthook");
	// Lefthook runs in a repo of its own, as the script asks git about the repo around its cwd. It
	// gets this repo's lefthook.yml and scripts, so the real wiring is what runs.
	const run = (message: string) => {
		const dir = emptyRepo();
		copyFileSync(join(root, "lefthook.yml"), join(dir, "lefthook.yml"));
		symlinkSync(join(root, "scripts"), join(dir, "scripts"));
		const file = join(tempDir(), "COMMIT_EDITMSG");
		writeFileSync(file, message);
		return spawnSync(lefthook, ["run", "commit-msg", file], {
			cwd: dir,
			env: sealedEnv(),
			encoding: "utf8",
		});
	};

	it("is run by Lefthook, which refuses a subject alone", () => {
		const r = run("Add the hook\n");
		expect(r.status).not.toBe(0);
		expect(`${r.stdout}${r.stderr}`).toContain("the body says why");
	});

	it("is run by Lefthook, which accepts a subject with a body", () => {
		expect(run("Add the hook\n\nBecause why.\n").status).toBe(0);
	});

	it("has AGENTS.md Checks name the hook and forbid --no-verify", () => {
		const agents = read("AGENTS.md");
		const start = agents.indexOf("## Checks");
		const end = agents.indexOf("\n## ", start + 1);
		const checks = agents.slice(start, end).replace(/\s+/g, " ");
		expect(checks).toContain("commit-msg");
		expect(checks).toContain("never commit with `--no-verify`");
	});
});

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("GLOSSARY.md (habits)", () => {
	const glossary = read("GLOSSARY.md");

	it.each([
		"Habit",
		"Habit order",
		"Check-in",
		"Backfill",
		"Streak",
		"Longest streak",
		"Freeze period",
	])("defines %s", (term) => {
		expect(glossary).toContain(`**${term}**\n`);
	});

	it("widens Working, Frozen and Archived to projects and habits", () => {
		expect(glossary).toContain(
			"Status of a project or habit that is in progress.",
		);
		expect(glossary).toContain("Status of a project or habit that is paused.");
		expect(glossary).toContain(
			"Status of a project or habit that is put away.",
		);
	});

	it("keeps Complete a project-only status", () => {
		expect(glossary).toContain(
			"**Complete**\nStatus of a project that is finished.",
		);
	});

	it("tells readers to avoid Done and Complete for Check-in", () => {
		expect(glossary).toMatch(/\*\*Check-in\*\*[\s\S]*?_Avoid_: Done, Complete/);
	});
});

describe("ADR 0006", () => {
	const adr = read(
		"docs/adr/0006-habit-freeze-periods-are-their-own-record.md",
	);

	it("has Context, Decision and the two rejected alternatives", () => {
		expect(adr).toMatch(/^## Context$/m);
		expect(adr).toMatch(/^## Decision$/m);
		expect(adr).toMatch(/^## Alternatives rejected$/m);
		expect(adr).toContain("activity log");
		expect(adr).toMatch(/skip.*Check-in/i);
	});

	it("amends §3: MCP today comes from FOCUS_TIMEZONE, default Asia/Bangkok", () => {
		expect(adr).toMatch(/^## Amendment 2026-12-21/m);
		expect(adr).toContain("`FOCUS_TIMEZONE`");
		expect(adr).toContain("`Asia/Bangkok`");
	});
});

describe("FOCUS_TIMEZONE setting", () => {
	it("is documented for deployment and passed to the api container", () => {
		expect(read("docs/deployment.md")).toContain("`FOCUS_TIMEZONE`");
		expect(read(".env.docker.example")).toContain(
			"FOCUS_TIMEZONE=Asia/Bangkok",
		);
		expect(read("docker-compose.yml")).toMatch(
			/FOCUS_TIMEZONE: \$\{FOCUS_TIMEZONE:-Asia\/Bangkok\}/,
		);
	});
});

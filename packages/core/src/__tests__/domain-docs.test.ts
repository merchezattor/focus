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

describe("GLOSSARY.md (milestones)", () => {
	const glossary = read("GLOSSARY.md");

	it.each(["Milestone", "Milestone link"])("defines %s", (term) => {
		expect(glossary).toContain(`**${term}**\n`);
	});

	it("defines a Milestone as a dated moment with a title, an optional description and a date", () => {
		expect(glossary).toMatch(
			/\*\*Milestone\*\*\nA dated moment you work toward[^\n]*title[^\n]*optional description[^\n]*date/,
		);
	});

	it("defines a Milestone link as many-to-many and separate from Parent", () => {
		expect(glossary).toMatch(
			/\*\*Milestone link\*\*\nA connection from a Milestone to a Goal or Project[^\n]*many-to-many[^\n]*separate from Parent/,
		);
	});
});

describe("ADR 0008", () => {
	const adr = read("docs/adr/0008-milestone-links-are-their-own-record.md");

	it("has Context, Decision and Alternatives rejected", () => {
		expect(adr).toMatch(/^## Context$/m);
		expect(adr).toMatch(/^## Decision$/m);
		expect(adr).toMatch(/^## Alternatives rejected$/m);
	});

	it("records a table of its own, cascade-only deletes and MCP left alone", () => {
		expect(adr).toContain("`milestone_links`");
		expect(adr).toMatch(/Parent/);
		expect(adr).toMatch(/cascade/i);
		expect(adr).toMatch(/MCP/);
	});
});

describe("ADR 0001 (amended for Milestone links)", () => {
	it("records that Linked to reuses the grouped list without No Parent", () => {
		const adr = read("docs/adr/0001-parent-picker-grouped-searchable.md");
		expect(adr).toMatch(/^## Amendment 2026-12-22/m);
		expect(adr).toContain("Linked to");
		expect(adr).toContain("No Parent");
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

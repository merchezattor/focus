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
		"Vacation",
	])("defines %s", (term) => {
		expect(glossary).toContain(`**${term}**\n`);
	});

	it("defines a Vacation as one range for every Habit that never changes a status", () => {
		expect(glossary).toMatch(
			/\*\*Vacation\*\*\n[^\n]*every Habit[^\n]*\n?[^\n]*status/,
		);
	});

	it("says a Streak skips Vacation days", () => {
		expect(glossary).toMatch(
			/\*\*Streak\*\*\n[^\n]*Vacation days[^\n]*skipped/,
		);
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

describe("ADR 0009", () => {
	const adr = read("docs/adr/0009-vacations-are-their-own-record.md");

	it("has Context, Decision, Consequences and Alternatives rejected", () => {
		expect(adr).toMatch(/^# 0009\. Vacations are their own record$/m);
		expect(adr).toMatch(/^## Context$/m);
		expect(adr).toMatch(/^## Decision$/m);
		expect(adr).toMatch(/^## Consequences$/m);
		expect(adr).toMatch(/^## Alternatives rejected$/m);
	});

	it("records one shared record, not per-Habit Freeze periods, and why", () => {
		expect(adr).toContain("`vacations`");
		expect(adr).toMatch(/not per-Habit Freeze periods/i);
		expect(adr).toMatch(/edit the dates once/i);
		expect(adr).toMatch(/added (in the middle of|during|mid)/i);
	});

	it("records that status is never flipped and no Freeze period is created", () => {
		expect(adr).toMatch(/never sets a Habit to Frozen/);
		expect(adr).toMatch(/no Freeze period/i);
	});

	it("records MCP-only creation as an experiment, with the Habits page dialog as the fallback", () => {
		expect(adr).toMatch(/MCP/);
		expect(adr).toMatch(/agent-first experiment/i);
		expect(adr).toMatch(/dialog on the Habits page/);
		expect(adr).toMatch(/fallback/i);
	});

	it("records the overlap, adjacency and date rules", () => {
		expect(adr).toMatch(/overlap[^\n]*refused/i);
		expect(adr).toMatch(/adjacent/i);
		expect(adr).toMatch(/local calendar dates/i);
	});

	it("amends ADR 0006 §4", () => {
		expect(adr).toContain("0006");
	});

	it("records the read-only web display in Amendment 2026-12-26", () => {
		expect(adr).toMatch(/^## Amendment 2026-12-26/m);
		const amendment = adr.slice(adr.search(/^## Amendment 2026-12-26/m));
		expect(amendment).toContain("GET /api/vacations");
		expect(amendment).toMatch(/read-only/i);
		expect(amendment).toContain("🏖️ Vacation until");
		expect(amendment).toMatch(/Calendar/);
		expect(amendment).toMatch(/no (web )?(create|control|write)/i);
	});

	it("no longer says the web will show Vacations only later", () => {
		expect(adr).not.toContain(
			"The web only shows Vacations, in a later change",
		);
		expect(adr).not.toContain("Until the web shows Vacations");
	});

	it("keeps MCP as the only way to create, edit and delete a Vacation", () => {
		expect(adr).toMatch(/only through MCP/);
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

	it("says in §4 that Streak math reads Check-ins, Freeze periods and Vacations, pointing at ADR 0009", () => {
		expect(adr).toMatch(
			/^4\. Streak math reads only Check-ins, Freeze periods and Vacations[^\n]*ADR 0009[^\n]*Amendment 2026-12-26/m,
		);
	});

	it("has an Amendment 2026-12-26 saying a Vacation touches no status and no Freeze period", () => {
		expect(adr).toMatch(/^## Amendment 2026-12-26: Vacations$/m);
		const amendment = adr.slice(adr.indexOf("## Amendment 2026-12-26"));
		expect(amendment).toContain("Vacations");
		expect(amendment).toMatch(/never[^\n]*Freeze period/i);
		expect(amendment).toContain("ADR 0009");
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

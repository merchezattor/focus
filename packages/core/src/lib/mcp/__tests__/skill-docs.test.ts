import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { goalTools } from "../tools/goals";
import { milestoneTools } from "../tools/milestones";
import { projectTools } from "../tools/projects";
import { vacationTools } from "../tools/vacations";

const skillFile = (path: string) =>
	readFileSync(
		new URL(`../../../../../../skills/focus/${path}`, import.meta.url),
		"utf8",
	);

const toolReference = skillFile("references/tools.md");

/** The text under a tool's `#### \`name\`` heading, up to the next heading. */
function sectionOf(tool: string): string {
	const start = toolReference.indexOf(`#### \`${tool}\``);
	if (start === -1) return "";
	const rest = toolReference.slice(start + 1);
	const next = rest.search(/\n#{3,4} /);
	return next === -1 ? rest : rest.slice(0, next);
}

describe("the Focus skill's tool reference", () => {
	it("documents every Milestone tool and each of its input fields", () => {
		for (const tool of milestoneTools) {
			const section = sectionOf(tool.name);
			expect(section, `${tool.name} has a section`).not.toBe("");
			for (const field of Object.keys(tool.schema.shape)) {
				expect(section, `${tool.name} documents ${field}`).toContain(
					`\`${field}\``,
				);
			}
		}
	});

	it("states the replace, clear and omit rule for Milestone links", () => {
		const update = sectionOf("focus_update_milestone");
		expect(update).toMatch(/replaces/i);
		expect(update).toMatch(/\[\]/);
		expect(update).toMatch(/omitted/i);
		expect(update).toMatch(/unchanged/i);
		// The handler sends the saved link lists back; the Returns line says so.
		const returns = update.split("\n").find((l) => l.startsWith("**Returns**"));
		expect(returns).toContain("goalIds?");
		expect(returns).toContain("projectIds?");

		const createReturns = sectionOf("focus_create_milestone")
			.split("\n")
			.find((l) => l.startsWith("**Returns**"));
		expect(createReturns).toContain("as saved");
		expect(createReturns).toMatch(/sent twice comes back once/);
		expect(createReturns).toContain("omitted list comes back as `[]`");

		const rule = toolReference.slice(
			toolReference.indexOf("### Milestone Tools"),
		);
		expect(rule).toContain("nothing is saved");
	});
});

describe("the Focus skill's Vacation documentation", () => {
	it("documents every Vacation tool and each of its input fields", () => {
		for (const tool of vacationTools) {
			const section = sectionOf(tool.name);
			expect(section, `${tool.name} has a section`).not.toBe("");
			for (const field of Object.keys(tool.schema.shape)) {
				expect(section, `${tool.name} documents ${field}`).toContain(
					`\`${field}\``,
				);
			}
		}
	});

	it("states the update rule: omitted keeps, null clears the title", () => {
		const update = sectionOf("focus_update_vacation");
		expect(update).toMatch(/omitted[^\n]*unchanged/i);
		expect(update).toMatch(/`null`[^\n]*clears/i);
		expect(update).toMatch(
			/only `id` is a no-op\s+that returns the current Vacation/,
		);
	});

	it("states the date and overlap rules once for the Vacation tools", () => {
		const rule = toolReference.slice(
			toolReference.indexOf("### Vacation Tools"),
		);
		expect(rule).toContain("YYYY-MM-DD");
		expect(rule).toMatch(/endDate[^\n]*before[^\n]*startDate/);
		expect(rule).toMatch(/overlap/i);
		expect(rule).toMatch(/day after/i);
	});

	it("documents `vacation` on focus_list_habits", () => {
		const section = sectionOf("focus_list_habits");
		expect(section).toContain("`vacation`");
		expect(section).toContain("null");
	});

	it("documents `vacations` on focus_list_check_ins, not narrowed by Habit filters", () => {
		const section = sectionOf("focus_list_check_ins");
		expect(section).toContain("`vacations`");
		expect(section).toContain("`freezePeriods`");
		expect(section).toMatch(/every Habit/);
	});

	it("routes Habits to workflows/habits.md, which names the four Vacation tools", () => {
		expect(skillFile("SKILL.md")).toContain("skills/focus/workflows/habits.md");
		const workflow = skillFile("workflows/habits.md");
		for (const tool of vacationTools) {
			expect(workflow, tool.name).toContain(`\`${tool.name}\``);
		}
		expect(workflow).toContain("`focus_list_habits`");
		expect(workflow).toContain("`focus_list_check_ins`");
	});

	it("tells an agent to use a Vacation, not Frozen, for a trip", () => {
		expect(skillFile("workflows/habits.md")).toMatch(/not .{0,20}frozen/i);
		expect(skillFile("SKILL.md")).toMatch(
			/Never set Habits to Frozen for a trip/,
		);
	});

	it("says Habit, Check-in and Vacation dates are local YYYY-MM-DD, not ISO 8601 UTC", () => {
		for (const path of ["SKILL.md", "references/enums_and_formats.md"]) {
			expect(skillFile(path), path).toMatch(
				/Habit, Check-in and Vacation dates[^\n]*local[^\n]*YYYY-MM-DD/,
			);
		}
	});

	it("lists vacation among the focus_list_actions entity types", () => {
		expect(sectionOf("focus_list_actions")).toContain('`"vacation"`');
	});
});

describe("the Focus skill's Goal documentation", () => {
	it("documents every Goal tool and each of its input fields", () => {
		for (const tool of goalTools) {
			const section = sectionOf(tool.name);
			expect(section, `${tool.name} has a section`).not.toBe("");
			for (const field of Object.keys(tool.schema.shape)) {
				expect(section, `${tool.name} documents ${field}`).toContain(
					`\`${field}\``,
				);
			}
		}
	});

	it("documents the fields that create a Project under a Goal", () => {
		const create = projectTools.find((t) => t.name === "focus_create_project");
		const section = sectionOf("focus_create_project");
		for (const field of Object.keys(create?.schema.shape ?? {})) {
			expect(section, `documents ${field}`).toContain(`\`${field}\``);
		}
		expect(section).not.toMatch(/`parentId`|`parentType`/);
	});

	it("routes Goals to workflows/goals.md, which names the four Goal tools", () => {
		expect(skillFile("SKILL.md")).toContain("skills/focus/workflows/goals.md");
		const workflow = skillFile("workflows/goals.md");
		for (const tool of goalTools) {
			expect(workflow, tool.name).toContain(`\`${tool.name}\``);
		}
	});
});

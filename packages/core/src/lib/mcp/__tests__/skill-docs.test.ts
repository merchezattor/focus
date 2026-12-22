import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { milestoneTools } from "../tools/milestones";

const toolReference = readFileSync(
	new URL(
		"../../../../../../skills/focus/references/tools.md",
		import.meta.url,
	),
	"utf8",
);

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

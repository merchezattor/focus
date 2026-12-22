import { describe, expect, it } from "vitest";
import { createGoal, createProject } from "@/test/fixtures";
import {
	decodeLinks,
	encodeLinks,
	resolveMilestoneLinks,
} from "../milestoneLinks";

describe("milestone link values", () => {
	it("encodes and decodes links with the Parent value encoding", () => {
		const links = { goalIds: ["g1", "g2"], projectIds: ["p1"] };
		expect(encodeLinks(links)).toEqual(["goal:g1", "goal:g2", "project:p1"]);
		expect(decodeLinks(encodeLinks(links))).toEqual(links);
	});
});

describe("resolveMilestoneLinks", () => {
	const goals = [
		createGoal({ id: "g1", name: "Zeta goal", color: "#111111" }),
		createGoal({ id: "g2", name: "Alpha goal", color: "#222222" }),
		createGoal({ id: "g3", name: "Not linked" }),
	];
	const projects = [
		createProject({ id: "p1", name: "Japanese N3", color: "#333333" }),
		createProject({
			id: "p2",
			name: "Japan Relocation",
			kind: "group",
			color: "#444444",
		}),
	];

	it("resolves linked ids to names, Goals first, and skips ids the user no longer has", () => {
		const resolved = resolveMilestoneLinks(
			{ goalIds: ["g1", "g2", "gone"], projectIds: ["p1", "p2", "gone"] },
			goals,
			projects,
		);

		expect(resolved.map((link) => link.name)).toEqual([
			"Alpha goal",
			"Zeta goal",
			"Japan Relocation",
			"Japanese N3",
		]);
		expect(resolved[0]).toEqual({
			value: "goal:g2",
			name: "Alpha goal",
			color: "#222222",
		});
	});

	it("resolves nothing for a Milestone with no links", () => {
		expect(
			resolveMilestoneLinks({ goalIds: [], projectIds: [] }, goals, projects),
		).toEqual([]);
	});
});

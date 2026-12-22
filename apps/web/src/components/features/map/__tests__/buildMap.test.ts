import { beforeEach, describe, expect, it } from "vitest";
import {
	createGoal,
	createMilestone,
	createProject,
	createTask,
	resetCounters,
} from "@/test/fixtures";
import { buildMap, type MapEdge, type MapNode, mapNodeSize } from "../buildMap";

// 09:00 local on 21 Dec 2026. buildMap takes the clock as an argument, so the
// tests need no fake timers.
const today = new Date(2026, 11, 21, 9, 0, 0);
const upcoming = new Date(2027, 0, 2, 12, 0, 0);

const goalNode = (id: string) => `goal-${id}`;
const projNode = (id: string) => `proj-${id}`;

function milestoneNodes(nodes: MapNode[]) {
	return nodes.filter((node) => node.type === "milestone-node");
}

function edgesInto(edges: MapEdge[], target: string) {
	return edges.filter((edge) => edge.target === target);
}

function box(node: MapNode) {
	const { width, height } = mapNodeSize(node.type);
	return {
		left: node.position.x,
		right: node.position.x + width,
		top: node.position.y,
		bottom: node.position.y + height,
	};
}

function overlaps(a: MapNode, b: MapNode) {
	const first = box(a);
	const second = box(b);
	return (
		first.left < second.right &&
		second.left < first.right &&
		first.top < second.bottom &&
		second.top < first.bottom
	);
}

function find(nodes: MapNode[], id: string) {
	const node = nodes.find((candidate) => candidate.id === id);
	if (!node) throw new Error(`no node ${id}`);
	return node;
}

describe("buildMap Milestones", () => {
	beforeEach(() => resetCounters());

	it("puts an upcoming Milestone linked to one Project below that Project, with one arrow from it", () => {
		const project = createProject({ id: "p1" });
		const milestone = createMilestone({
			id: "m1",
			title: "Launch",
			targetDate: upcoming,
			projectIds: ["p1"],
		});

		const { nodes, edges } = buildMap({
			goals: [],
			projects: [project],
			tasks: [],
			milestones: [milestone],
			today,
		});

		const milestones = milestoneNodes(nodes);
		expect(milestones).toHaveLength(1);
		const arrows = edgesInto(edges, "milestone-m1");
		expect(arrows).toHaveLength(1);
		expect(arrows[0].source).toBe(projNode("p1"));
		expect(arrows[0].markerEnd).toBeDefined();
		const projectNode = find(nodes, projNode("p1"));
		expect(milestones[0].position.y).toBeGreaterThanOrEqual(
			projectNode.position.y + mapNodeSize(projectNode.type).height,
		);
	});

	it("shows a Milestone linked to a Goal and two Projects once, with three arrows into it", () => {
		const goal = createGoal({ id: "g1" });
		const projects = [
			createProject({ id: "a", goalId: "g1" }),
			createProject({ id: "b", goalId: "g1" }),
		];
		const milestone = createMilestone({
			id: "m1",
			targetDate: upcoming,
			goalIds: ["g1"],
			projectIds: ["a", "b"],
		});

		const { nodes, edges } = buildMap({
			goals: [goal],
			projects,
			tasks: [],
			milestones: [milestone],
			today,
		});

		const milestones = milestoneNodes(nodes);
		expect(milestones).toHaveLength(1);
		const arrows = edgesInto(edges, "milestone-m1");
		expect(arrows.map((edge) => edge.source).sort()).toEqual(
			[goalNode("g1"), projNode("a"), projNode("b")].sort(),
		);
		for (const source of arrows.map((edge) => edge.source)) {
			const linked = find(nodes, source);
			expect(milestones[0].position.y).toBeGreaterThanOrEqual(
				linked.position.y + mapNodeSize(linked.type).height,
			);
		}
	});

	it("leaves out a Milestone whose date is past", () => {
		const project = createProject({ id: "p1" });
		const yesterday = new Date(2026, 11, 20, 23, 59);

		const { nodes } = buildMap({
			goals: [],
			projects: [project],
			tasks: [],
			milestones: [
				createMilestone({ targetDate: yesterday, projectIds: ["p1"] }),
			],
			today,
		});

		expect(milestoneNodes(nodes)).toHaveLength(0);
	});

	it("leaves out a Milestone with no links", () => {
		const { nodes } = buildMap({
			goals: [createGoal({ id: "g1" })],
			projects: [createProject({ id: "p1" })],
			tasks: [],
			milestones: [createMilestone({ targetDate: upcoming })],
			today,
		});

		expect(milestoneNodes(nodes)).toHaveLength(0);
	});

	it("leaves out a Milestone linked only to Archived or Complete Projects", () => {
		const projects = [
			createProject({ id: "old", status: "archived" }),
			createProject({ id: "done", status: "complete" }),
		];

		const { nodes, edges } = buildMap({
			goals: [],
			projects,
			tasks: [],
			milestones: [
				createMilestone({
					id: "m1",
					targetDate: upcoming,
					projectIds: ["old", "done"],
				}),
			],
			today,
		});

		expect(milestoneNodes(nodes)).toHaveLength(0);
		expect(edgesInto(edges, "milestone-m1")).toHaveLength(0);
	});

	it("draws arrows only from linked items that are on the Map", () => {
		const projects = [
			createProject({ id: "live" }),
			createProject({ id: "old", status: "archived" }),
		];

		const { edges } = buildMap({
			goals: [],
			projects,
			tasks: [],
			milestones: [
				createMilestone({
					id: "m1",
					targetDate: upcoming,
					// "gone" is an id the user no longer has.
					projectIds: ["live", "old", "gone"],
					goalIds: ["no-goal"],
				}),
			],
			today,
		});

		const arrows = edgesInto(edges, "milestone-m1");
		expect(arrows.map((edge) => edge.source)).toEqual([projNode("live")]);
	});

	it("shows a Milestone linked to a Goal and an Archived or Complete Project with one arrow, from the Goal", () => {
		const { nodes, edges } = buildMap({
			goals: [createGoal({ id: "g1" })],
			projects: [
				createProject({ id: "old", status: "archived" }),
				createProject({ id: "done", status: "complete" }),
			],
			tasks: [],
			milestones: [
				createMilestone({
					id: "m1",
					targetDate: upcoming,
					goalIds: ["g1"],
					projectIds: ["old", "done"],
				}),
			],
			today,
		});

		expect(milestoneNodes(nodes)).toHaveLength(1);
		const arrows = edgesInto(edges, "milestone-m1");
		expect(arrows.map((edge) => edge.source)).toEqual([goalNode("g1")]);
	});

	it("shows a Milestone dated today with the label Today", () => {
		const { nodes } = buildMap({
			goals: [],
			projects: [createProject({ id: "p1" })],
			tasks: [],
			milestones: [
				createMilestone({
					targetDate: new Date(2026, 11, 21, 23, 59),
					projectIds: ["p1"],
				}),
			],
			today,
		});

		const [milestone] = milestoneNodes(nodes);
		expect(milestone.data.daysLeftLabel).toBe("Today");
	});

	it("counts days left by calendar day, not by 24 hours", () => {
		const lateEvening = new Date(2026, 11, 21, 23, 30);
		const projects = [createProject({ id: "p1" })];

		const tomorrow = buildMap({
			goals: [],
			projects,
			tasks: [],
			milestones: [
				createMilestone({
					targetDate: new Date(2026, 11, 22, 0, 30),
					projectIds: ["p1"],
				}),
			],
			today: lateEvening,
		});
		const later = buildMap({
			goals: [],
			projects,
			tasks: [],
			milestones: [
				createMilestone({
					targetDate: new Date(2027, 0, 2, 12, 0),
					projectIds: ["p1"],
				}),
			],
			today,
		});

		expect(milestoneNodes(tomorrow.nodes)[0].data.daysLeftLabel).toBe(
			"in 1 day",
		);
		expect(milestoneNodes(later.nodes)[0].data.daysLeftLabel).toBe(
			"in 12 days",
		);
	});

	it("lays out Milestone nodes without overlapping any other node", () => {
		const goals = [createGoal({ id: "g1" }), createGoal({ id: "g2" })];
		const projects = [
			createProject({ id: "a", goalId: "g1" }),
			createProject({ id: "b", goalId: "g1" }),
			createProject({ id: "c", goalId: "g2" }),
			createProject({ id: "d", parentProjectId: "c" }),
			createProject({ id: "e", parentProjectId: "c" }),
			createProject({ id: "loose" }),
		];
		const tasks = ["a", "b", "c", "d", "loose"].map((projectId) =>
			createTask({ projectId }),
		);
		const milestones = [
			// Same rank as the Projects when linked to a Goal only.
			createMilestone({
				id: "m1",
				targetDate: upcoming,
				goalIds: ["g1"],
			}),
			createMilestone({
				id: "m2",
				targetDate: upcoming,
				goalIds: ["g1", "g2"],
				projectIds: ["a", "b", "c"],
			}),
			createMilestone({
				id: "m3",
				targetDate: upcoming,
				projectIds: ["a", "d"],
			}),
			createMilestone({
				id: "m4",
				targetDate: upcoming,
				projectIds: ["loose"],
			}),
			createMilestone({
				id: "m5",
				targetDate: today,
				projectIds: ["e", "loose"],
			}),
		];

		const { nodes } = buildMap({ goals, projects, tasks, milestones, today });

		const placed = milestoneNodes(nodes);
		expect(placed).toHaveLength(5);
		for (const milestone of placed) {
			for (const other of nodes) {
				if (other.id === milestone.id) continue;
				expect(
					overlaps(milestone, other),
					`${milestone.id} overlaps ${other.id}`,
				).toBe(false);
			}
		}
	});

	it("keeps the Goal, Project and task-summary nodes and edges the same when Milestones are added", () => {
		const goals = [createGoal({ id: "g1" })];
		const projects = [
			createProject({ id: "a", goalId: "g1" }),
			createProject({ id: "b", parentProjectId: "a", status: "frozen" }),
		];
		const tasks = [createTask({ projectId: "a", priority: "p1" })];
		const withoutMilestones = buildMap({
			goals,
			projects,
			tasks,
			milestones: [],
			today,
		});
		const withMilestones = buildMap({
			goals,
			projects,
			tasks,
			milestones: [
				createMilestone({
					targetDate: upcoming,
					goalIds: ["g1"],
					projectIds: ["a", "b"],
				}),
			],
			today,
		});

		const isMilestoneEdge = (edge: { target: string }) =>
			edge.target.startsWith("milestone-");
		const stripPosition = ({ position: _position, ...rest }: MapNode) => rest;
		expect(
			withMilestones.nodes
				.filter((node) => node.type !== "milestone-node")
				.map(stripPosition),
		).toEqual(withoutMilestones.nodes.map(stripPosition));
		expect(withMilestones.edges.filter((e) => !isMilestoneEdge(e))).toEqual(
			withoutMilestones.edges,
		);
	});
});

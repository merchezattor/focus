import { type Edge, type Node, Position } from "@xyflow/react";
import type { Goal, MilestoneWithLinks, Project, Task } from "@/types";
import {
	daysUntilMilestone,
	formatDaysLeft,
	isUpcomingMilestone,
} from "../milestones/milestoneDays";

// Using require() instead of import because @dagrejs/dagre's ESM bundle
// contains a dynamic require shim that Turbopack rejects.
// require() resolves to the CJS build which works correctly.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const dagre = require("@dagrejs/dagre");

export type MapNode = Node & { position: { x: number; y: number } };
export type MapEdge = Edge;

export interface MapInput {
	goals: Goal[];
	projects: Project[];
	tasks: Task[];
	milestones: MilestoneWithLinks[];
	/** The clock, so "upcoming" and "days left" are decided by the caller. */
	today: Date;
}

const nodeSize = { width: 200, height: 50 };
const summaryNodeSize = { width: 180, height: 120 };
const milestoneNodeSize = { width: 200, height: 76 };

/** The box a node is drawn in. Dagre lays out with it and the node renders at it. */
export function mapNodeSize(type: string | undefined) {
	if (type === "task-summary") return summaryNodeSize;
	if (type === "milestone-node") return milestoneNodeSize;
	return nodeSize;
}

function getLayoutedElements(nodes: Node[], edges: Edge[], direction = "TB") {
	const dagreGraph = new dagre.graphlib.Graph();
	dagreGraph.setDefaultEdgeLabel(() => ({}));

	const isHorizontal = direction === "LR";
	dagreGraph.setGraph({
		rankdir: direction,
		nodesep: 150,
		ranksep: 100,
	});

	for (const node of nodes) {
		// A copy: dagre stores its x and y on the object it is given, and the
		// sizes are shared between nodes of a type.
		dagreGraph.setNode(node.id, { ...mapNodeSize(node.type) });
	}

	for (const edge of edges) {
		dagreGraph.setEdge(edge.source, edge.target);
	}

	dagre.layout(dagreGraph);

	const newNodes: MapNode[] = nodes.map((node) => {
		const nodeWithPosition = dagreGraph.node(node.id);
		const { width, height } = mapNodeSize(node.type);

		return {
			...node,
			targetPosition: isHorizontal ? Position.Left : Position.Top,
			sourcePosition: isHorizontal ? Position.Right : Position.Bottom,
			position: {
				x: nodeWithPosition.x - width / 2,
				y: nodeWithPosition.y - height / 2,
			},
		};
	});

	return { nodes: newNodes, edges };
}

/**
 * The Map: Goals, Projects and task summaries as before, plus each upcoming
 * Milestone that has at least one linked Goal or Project on the Map. Each such
 * linked node gets an arrow into the Milestone, which dagre then ranks below
 * all of them.
 */
export function buildMap({
	goals,
	projects,
	tasks,
	milestones,
	today,
}: MapInput): { nodes: MapNode[]; edges: MapEdge[] } {
	const nodes: Node[] = [];
	const edges: Edge[] = [];

	for (const goal of goals) {
		nodes.push({
			id: `goal-${goal.id}`,
			type: "goal-node",
			position: { x: 0, y: 0 },
			data: { label: goal.name, color: goal.color },
		});
	}

	const allProjects = projects.filter(
		(p) => p.status !== "archived" && p.status !== "complete",
	);

	for (const project of allProjects) {
		const nodeId = `proj-${project.id}`;
		const isWorking = project.status === "working";
		const isFrozen = project.status === "frozen";

		const label = project.name;

		let className = "border rounded-md p-2.5 font-bold text-center";
		if (isWorking) {
			className +=
				" bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100";
		} else if (isFrozen) {
			className +=
				" bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-800";
		} else {
			className +=
				" bg-gray-100 dark:bg-zinc-800 text-gray-500 dark:text-gray-400 border-gray-300 dark:border-zinc-700";
		}

		nodes.push({
			id: nodeId,
			type: "project-node",
			position: { x: 0, y: 0 },
			data: {
				label,
				className,
				priority: project.priority,
				isFrozen,
				borderColor: isWorking ? project.color || "#777" : undefined,
				opacity: isWorking ? 1 : isFrozen ? 0.9 : 0.6,
			},
		});

		if (project.goalId) {
			edges.push({
				id: `e-goal-${project.goalId}-proj-${project.id}`,
				source: `goal-${project.goalId}`,
				target: nodeId,
				animated: true,
				style: { stroke: "#999", strokeWidth: 2 },
			});
		} else if (project.parentProjectId) {
			edges.push({
				id: `e-parent-${project.parentProjectId}-proj-${project.id}`,
				source: `proj-${project.parentProjectId}`,
				target: nodeId,
				animated: true,
				style: { stroke: "#999", strokeWidth: 2 },
			});
		}
	}

	const tasksByProject: Record<string, Record<string, number>> = {};

	for (const task of tasks) {
		if (!task.projectId) continue;

		if (!tasksByProject[task.projectId]) {
			tasksByProject[task.projectId] = { p1: 0, p2: 0, p3: 0, p4: 0 };
		}

		const p = task.priority || "p4";
		if (tasksByProject[task.projectId][p] !== undefined) {
			tasksByProject[task.projectId][p]++;
		} else {
			tasksByProject[task.projectId].p4++;
		}
	}

	for (const [projectId, counts] of Object.entries(tasksByProject)) {
		const associatedProject = allProjects.find((p) => p.id === projectId);
		if (!associatedProject || associatedProject.status !== "working") {
			continue;
		}

		const nodeId = `summary-${projectId}`;
		const totalTasks = Object.values(counts).reduce((a, b) => a + b, 0);
		if (totalTasks === 0) continue;

		nodes.push({
			id: nodeId,
			type: "task-summary",
			position: { x: 0, y: 0 },
			data: { counts },
		});

		edges.push({
			id: `e-proj-${projectId}-summary`,
			source: `proj-${projectId}`,
			target: nodeId,
			animated: true,
			style: { stroke: "#e5e7eb", strokeWidth: 1, strokeDasharray: "5,5" },
		});
	}

	// Milestones come last: which links count depends on what is on the Map.
	const onMap = new Set(nodes.map((node) => node.id));

	for (const milestone of milestones) {
		if (!isUpcomingMilestone(milestone.targetDate, today)) continue;

		const sources = [
			...milestone.goalIds.map((id) => `goal-${id}`),
			...milestone.projectIds.map((id) => `proj-${id}`),
		].filter((id) => onMap.has(id));
		if (sources.length === 0) continue;

		const nodeId = `milestone-${milestone.id}`;
		nodes.push({
			id: nodeId,
			type: "milestone-node",
			position: { x: 0, y: 0 },
			data: {
				label: milestone.title,
				targetDate: new Date(milestone.targetDate).toISOString(),
				daysLeftLabel: formatDaysLeft(
					daysUntilMilestone(milestone.targetDate, today),
				),
			},
		});

		for (const source of sources) {
			edges.push({
				id: `e-${source}-${nodeId}`,
				source,
				target: nodeId,
				// The string form keeps this file free of xyflow's MarkerType enum.
				markerEnd: { type: "arrowclosed", color: "#d97706" },
				style: { stroke: "#d97706", strokeWidth: 2 },
			});
		}
	}

	return getLayoutedElements(nodes, edges, "TB");
}

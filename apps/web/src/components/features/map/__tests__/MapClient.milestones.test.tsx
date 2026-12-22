import type { ComponentType } from "react";
import { describe, expect, it, vi } from "vitest";

// The clock is set before the imports below run: 09:00 local on 21 Dec 2026.
vi.hoisted(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2026, 11, 21, 9, 0, 0));
});

import { createGoal, createMilestone, createProject } from "@/test/fixtures";
import { render, screen } from "@/test/test-utils";

// Unlike MapClient.test.tsx, this mock renders each node with its node type, so
// the test sees what a Milestone node shows, not just its label.
vi.mock("@xyflow/react", () => ({
	Background: () => null,
	Controls: () => null,
	Handle: () => null,
	Position: { Top: "top", Bottom: "bottom", Left: "left", Right: "right" },
	ReactFlow: ({
		nodes,
		nodeTypes,
	}: {
		nodes: Array<{ id: string; type: string; data: Record<string, unknown> }>;
		nodeTypes: Record<string, ComponentType<{ data: Record<string, unknown> }>>;
	}) => (
		<div>
			{nodes.map((node) => {
				const NodeComponent = nodeTypes[node.type];
				return (
					<div key={node.id} data-testid={node.id}>
						<NodeComponent data={node.data} />
					</div>
				);
			})}
		</div>
	),
	useEdgesState: (initialEdges: unknown[]) => [initialEdges, vi.fn(), vi.fn()],
	useNodesState: (initialNodes: unknown[]) => [initialNodes, vi.fn(), vi.fn()],
}));

import { MapClient } from "../MapClient";

describe("MapClient Milestones", () => {
	it("shows an upcoming Milestone's title, date and days left, and omits past and unlinked ones", () => {
		const goal = createGoal({ id: "g1", name: "Relocate" });
		const project = createProject({ id: "p1", name: "Japanese N3" });

		render(
			<MapClient
				initialGoals={[goal]}
				initialProjects={[project]}
				initialTasks={[]}
				initialMilestones={[
					createMilestone({
						title: "Moving to Japan",
						targetDate: new Date(2027, 0, 2, 12, 0),
						goalIds: ["g1"],
						projectIds: ["p1"],
					}),
					createMilestone({
						title: "Exam day",
						targetDate: new Date(2026, 11, 21, 18, 0),
						projectIds: ["p1"],
					}),
					createMilestone({
						title: "Old trip",
						targetDate: new Date(2026, 11, 20, 12, 0),
						projectIds: ["p1"],
					}),
					createMilestone({
						title: "Someday",
						targetDate: new Date(2027, 5, 1, 12, 0),
					}),
				]}
			/>,
		);

		expect(screen.getByText("Moving to Japan")).toBeInTheDocument();
		expect(screen.getByText(/Jan 2, 2027/)).toBeInTheDocument();
		expect(screen.getByText(/in 12 days/)).toBeInTheDocument();
		expect(screen.getByText("Exam day")).toBeInTheDocument();
		expect(screen.getByText(/Dec 21, 2026 · Today/)).toBeInTheDocument();
		expect(screen.queryByText("Old trip")).not.toBeInTheDocument();
		expect(screen.queryByText("Someday")).not.toBeInTheDocument();
	});
});

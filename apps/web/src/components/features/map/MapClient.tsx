"use client";

import {
	Background,
	Controls,
	Handle,
	type NodeProps,
	Position,
	ReactFlow,
	useEdgesState,
	useNodesState,
} from "@xyflow/react";
import { format } from "date-fns";
import { Flag, Milestone as MilestoneIcon, Snowflake } from "lucide-react";
import { useMemo } from "react";

import { PRIORITY_COLORS as PRIORITY_COLOR_MAP } from "@/lib/priority-colors";

const PRIORITY_COLORS: Record<string, string> = PRIORITY_COLOR_MAP;

import "@xyflow/react/dist/style.css";
import type { Goal, MilestoneWithLinks, Project, Task } from "@/types";
import { buildMap, type MapNodeType, mapNodeSize } from "./buildMap";

interface MapClientProps {
	initialProjects: Project[];
	initialTasks: Task[];
	initialGoals: Goal[];
	initialMilestones: MilestoneWithLinks[];
}

const nodeWidth = mapNodeSize("goal-node").width;
const summaryNodeWidth = mapNodeSize("task-summary").width;
// The same box dagre laid the node out in, so a Milestone cannot grow into a neighbour.
const milestoneNodeSize = mapNodeSize("milestone-node");

const TaskSummaryNode = ({ data }: NodeProps) => {
	const counts = data.counts as Record<string, number>;

	return (
		<div
			className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 shadow-md flex flex-col gap-1 text-xs"
			style={{ width: summaryNodeWidth }}
		>
			<Handle
				type="target"
				position={Position.Top}
				style={{ visibility: "hidden" }}
			/>

			<div className="font-semibold border-b border-gray-100 dark:border-zinc-800 pb-1 mb-1 text-zinc-900 dark:text-zinc-100">
				Tasks Summary
			</div>

			<div className="flex justify-between text-red-500 dark:text-red-400">
				<span>High (P1)</span>
				<span className="font-bold">{counts.p1 || 0}</span>
			</div>
			<div className="flex justify-between text-orange-500 dark:text-orange-400">
				<span>Medium (P2)</span>
				<span className="font-bold">{counts.p2 || 0}</span>
			</div>
			<div className="flex justify-between text-blue-500 dark:text-blue-400">
				<span>Low (P3)</span>
				<span className="font-bold">{counts.p3 || 0}</span>
			</div>
			<div className="flex justify-between text-gray-500 dark:text-gray-400">
				<span>None (P4)</span>
				<span className="font-bold">{counts.p4 || 0}</span>
			</div>
		</div>
	);
};

const GoalNode = ({ data }: NodeProps) => {
	return (
		<div
			className="bg-white dark:bg-zinc-900 border-2 rounded-lg p-3 font-bold text-base text-center text-zinc-900 dark:text-zinc-100"
			style={{ borderColor: data.color as string, width: nodeWidth }}
		>
			{data.label as React.ReactNode}
			<Handle
				type="source"
				position={Position.Bottom}
				style={{ visibility: "hidden" }}
			/>
		</div>
	);
};

const ProjectNode = ({ data }: NodeProps) => {
	const priority = data.priority as string | undefined;
	const isFrozen = data.isFrozen as boolean;

	return (
		<div
			className={data.className as string}
			style={{
				borderColor: data.borderColor as string | undefined,
				opacity: data.opacity as number,
				width: nodeWidth,
			}}
		>
			<Handle
				type="target"
				position={Position.Top}
				style={{ visibility: "hidden" }}
			/>

			<div className="flex items-center justify-between w-full min-w-0">
				<div className="flex items-center justify-center gap-1.5 flex-1 min-w-0 truncate">
					{isFrozen && <Snowflake className="w-4 h-4 text-sky-500 shrink-0" />}
					<span className="truncate">{data.label as React.ReactNode}</span>
				</div>
				{priority && priority !== "p4" && (
					<Flag
						className="w-4 h-4 shrink-0 ml-1.5"
						style={{ color: PRIORITY_COLORS[priority] }}
					/>
				)}
			</div>

			<Handle
				type="source"
				position={Position.Bottom}
				style={{ visibility: "hidden" }}
			/>
		</div>
	);
};

// An amber pill, unlike the white rectangles of Goals and Projects. It only
// takes arrows in: a Milestone is where work leads, so it has no source handle.
const MilestoneNode = ({ data }: NodeProps) => {
	return (
		<div
			className="flex flex-col justify-center gap-0.5 rounded-full border-2 border-amber-500 bg-amber-50 px-4 text-center text-amber-950 shadow-md dark:bg-amber-950 dark:text-amber-50"
			style={milestoneNodeSize}
		>
			<Handle
				type="target"
				position={Position.Top}
				style={{ visibility: "hidden" }}
			/>
			<div className="flex items-center justify-center gap-1.5 text-sm font-bold">
				<MilestoneIcon className="h-4 w-4 shrink-0" />
				<span className="truncate">{data.label as React.ReactNode}</span>
			</div>
			<div className="truncate text-xs text-amber-800 dark:text-amber-200">
				{format(new Date(data.targetDate as string), "MMM d, yyyy")} ·{" "}
				{data.daysLeftLabel as string}
			</div>
		</div>
	);
};

const nodeTypes = {
	"task-summary": TaskSummaryNode,
	"goal-node": GoalNode,
	"project-node": ProjectNode,
	"milestone-node": MilestoneNode,
} satisfies Record<MapNodeType, unknown>;

export function MapClient({
	initialProjects,
	initialTasks,
	initialGoals,
	initialMilestones,
}: MapClientProps) {
	const { nodes: initialLayoutNodes, edges: initialLayoutEdges } = useMemo(
		() =>
			buildMap({
				goals: initialGoals,
				projects: initialProjects,
				tasks: initialTasks,
				milestones: initialMilestones,
				today: new Date(),
			}),
		[initialProjects, initialTasks, initialGoals, initialMilestones],
	);

	const [nodes, _setNodes, onNodesChange] = useNodesState(initialLayoutNodes);
	const [edges, _setEdges, onEdgesChange] = useEdgesState(initialLayoutEdges);

	return (
		<div style={{ width: "100%", height: "calc(100vh - 100px)" }}>
			<ReactFlow
				nodes={nodes}
				edges={edges}
				onNodesChange={onNodesChange}
				onEdgesChange={onEdgesChange}
				nodeTypes={nodeTypes}
				fitView
			>
				<Background />
				<Controls />
			</ReactFlow>
		</div>
	);
}

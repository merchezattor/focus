import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { actionTools } from "./tools/actions";
import { goalTools } from "./tools/goals";
import { habitTools } from "./tools/habits";
import { milestoneTools } from "./tools/milestones";
import { projectTools } from "./tools/projects";
import { taskTools } from "./tools/tasks";
import { vacationTools } from "./tools/vacations";
import type { MCPResponse, MCPServerContext } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ToolHandler = (
	args: any,
	context: MCPServerContext,
) => Promise<MCPResponse>;

// The SDK counts array elements and object keys, and sets no limit by default.
// The largest input is focus_create_project_roadmap, which still fits well over
// a thousand Tasks in one call.
const MAX_TOOL_INPUT_ELEMENTS = 10_000;

export function createMcpServer(context: MCPServerContext): McpServer {
	const server = new McpServer(
		{
			name: "focus-mcp",
			version: "1.0.0",
		},
		{ maxToolInputElements: MAX_TOOL_INPUT_ELEMENTS },
	);

	for (const tool of taskTools) {
		server.tool(
			tool.name,
			tool.description,
			tool.schema.shape,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			async (args: any) => {
				const handler = tool.handler as ToolHandler;
				const result = await handler(args, context);
				return {
					content: result.content.map((item) => ({
						type: "text" as const,
						text: item.text,
					})),
					isError: result.isError,
				};
			},
		);
	}

	for (const tool of projectTools) {
		server.tool(
			tool.name,
			tool.description,
			tool.schema.shape,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			async (args: any) => {
				const handler = tool.handler as ToolHandler;
				const result = await handler(args, context);
				return {
					content: result.content.map((item) => ({
						type: "text" as const,
						text: item.text,
					})),
					isError: result.isError,
				};
			},
		);
	}

	for (const tool of goalTools) {
		server.tool(
			tool.name,
			tool.description,
			tool.schema.shape,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			async (args: any) => {
				const handler = tool.handler as ToolHandler;
				const result = await handler(args, context);
				return {
					content: result.content.map((item) => ({
						type: "text" as const,
						text: item.text,
					})),
					isError: result.isError,
				};
			},
		);
	}

	for (const tool of milestoneTools) {
		server.tool(
			tool.name,
			tool.description,
			tool.schema.shape,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			async (args: any) => {
				const handler = tool.handler as ToolHandler;
				const result = await handler(args, context);
				return {
					content: result.content.map((item) => ({
						type: "text" as const,
						text: item.text,
					})),
					isError: result.isError,
				};
			},
		);
	}

	for (const tool of habitTools) {
		server.tool(
			tool.name,
			tool.description,
			tool.schema.shape,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			async (args: any) => {
				const handler = tool.handler as ToolHandler;
				const result = await handler(args, context);
				return {
					content: result.content.map((item) => ({
						type: "text" as const,
						text: item.text,
					})),
					isError: result.isError,
				};
			},
		);
	}

	for (const tool of vacationTools) {
		server.tool(
			tool.name,
			tool.description,
			tool.schema.shape,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			async (args: any) => {
				const handler = tool.handler as ToolHandler;
				const result = await handler(args, context);
				return {
					content: result.content.map((item) => ({
						type: "text" as const,
						text: item.text,
					})),
					isError: result.isError,
				};
			},
		);
	}

	for (const tool of actionTools) {
		server.tool(
			tool.name,
			tool.description,
			tool.schema.shape,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			async (args: any) => {
				const handler = tool.handler as ToolHandler;
				const result = await handler(args, context);
				return {
					content: result.content.map((item) => ({
						type: "text" as const,
						text: item.text,
					})),
					isError: result.isError,
				};
			},
		);
	}

	return server;
}

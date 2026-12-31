import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { createMcpServer } from "../server";

const context = {
	user: {
		id: "user-123",
		name: "Test User",
		email: "test@example.com",
		emailVerified: true,
		image: null,
		createdAt: new Date(),
		updatedAt: new Date(),
	},
	actorType: "agent" as const,
	tokenName: "hermes",
};

async function connect() {
	const server = createMcpServer(context);
	const client = new Client({ name: "test", version: "1.0.0" });
	const [clientTransport, serverTransport] =
		InMemoryTransport.createLinkedPair();
	await Promise.all([
		server.connect(serverTransport),
		client.connect(clientTransport),
	]);
	return client;
}

describe("the MCP server", () => {
	it("registers the seven Habit tools with their required inputs", async () => {
		const client = await connect();
		const { tools } = await client.listTools();
		const required = (name: string) => {
			const tool = tools.find((t) => t.name === name);
			expect(tool, `${name} is registered`).toBeDefined();
			return [...((tool?.inputSchema.required as string[]) ?? [])].sort();
		};

		expect(required("focus_list_habits")).toEqual([]);
		expect(required("focus_create_habit")).toEqual(["emoji", "title"]);
		expect(required("focus_update_habit")).toEqual(["id"]);
		expect(required("focus_delete_habit")).toEqual(["id"]);
		expect(required("focus_check_in")).toEqual(["date", "habitId"]);
		expect(required("focus_undo_check_in")).toEqual(["date", "habitId"]);
		expect(required("focus_list_check_ins")).toEqual(["from", "to"]);
	});

	it("registers the four Vacation tools with their required inputs", async () => {
		const client = await connect();
		const { tools } = await client.listTools();
		const required = (name: string) => {
			const tool = tools.find((t) => t.name === name);
			expect(tool, `${name} is registered`).toBeDefined();
			return [...((tool?.inputSchema.required as string[]) ?? [])].sort();
		};

		expect(required("focus_create_vacation")).toEqual(["endDate", "startDate"]);
		expect(required("focus_list_vacations")).toEqual([]);
		expect(required("focus_update_vacation")).toEqual(["id"]);
		expect(required("focus_delete_vacation")).toEqual(["id"]);
	});

	it("refuses a Vacation without dates before any handler runs", async () => {
		const client = await connect();
		const result = await client.callTool({
			name: "focus_create_vacation",
			arguments: { title: "Chiang Mai" },
		});
		expect(result.isError).toBe(true);
		expect(JSON.stringify(result.content)).toContain("startDate");
	});

	it("offers goalIds and projectIds as optional UUID arrays on focus_create_milestone and focus_update_milestone", async () => {
		const client = await connect();
		const { tools } = await client.listTools();

		for (const name of ["focus_create_milestone", "focus_update_milestone"]) {
			const tool = tools.find((t) => t.name === name);
			expect(tool, `${name} is registered`).toBeDefined();
			const properties = tool?.inputSchema.properties as Record<
				string,
				{ type?: string; items?: { type?: string; format?: string } }
			>;
			for (const field of ["goalIds", "projectIds"]) {
				expect(properties[field]?.type, `${name}.${field}`).toBe("array");
				expect(properties[field]?.items).toMatchObject({
					type: "string",
					format: "uuid",
				});
				expect(tool?.inputSchema.required ?? []).not.toContain(field);
			}
		}
	});

	it("refuses a Milestone link id that is not a UUID before any handler runs", async () => {
		const client = await connect();
		const result = await client.callTool({
			name: "focus_update_milestone",
			arguments: {
				id: "11111111-1111-4111-8111-111111111111",
				goalIds: ["japan"],
			},
		});
		expect(result.isError).toBe(true);
		expect(JSON.stringify(result.content)).toContain("goalIds");
	});

	it("refuses a Check-in without a date before any handler runs", async () => {
		const client = await connect();
		const result = await client.callTool({
			name: "focus_check_in",
			arguments: { habitId: "11111111-1111-4111-8111-111111111111" },
		});
		expect(result.isError).toBe(true);
		expect(JSON.stringify(result.content)).toContain("date");
	});

	it("refuses a call with more than 10,000 input elements before any handler runs", async () => {
		const client = await connect();
		const result = await client.callTool({
			name: "focus_list_habits",
			arguments: { status: Array(10_001).fill("working") },
		});
		expect(result.isError).toBe(true);
		expect(JSON.stringify(result.content)).toContain("maximum of 10000");
	});
});

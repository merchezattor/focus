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

	it("refuses a Check-in without a date before any handler runs", async () => {
		const client = await connect();
		const result = await client.callTool({
			name: "focus_check_in",
			arguments: { habitId: "11111111-1111-4111-8111-111111111111" },
		});
		expect(result.isError).toBe(true);
		expect(JSON.stringify(result.content)).toContain("date");
	});
});

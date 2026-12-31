import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
	const agent = {
		user: {
			id: "user-123",
			name: "",
			email: "a@b.c",
			emailVerified: true,
			image: null,
			createdAt: new Date(),
			updatedAt: new Date(),
		},
		actorType: "agent" as const,
		tokenName: "hermes",
	};
	const state: { auth: typeof agent | null } = { auth: agent };
	return { state, agent };
});

vi.mock("../../auth-context", () => ({
	getAuthenticatedUser: async () => h.state.auth,
}));

const { mcpRouter } = await import("../mcp");
const app = new Hono().route("/api/mcp", mcpRouter);

function initialize(clientName = "test") {
	return app.request("/api/mcp", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "initialize",
			params: {
				protocolVersion: "2025-06-18",
				capabilities: {},
				clientInfo: { name: clientName, version: "1.0.0" },
			},
		}),
	});
}

beforeEach(() => {
	h.state.auth = h.agent;
});

describe("the MCP route", () => {
	it("opens a session for an authenticated agent", async () => {
		const res = await initialize();
		expect(res.status).toBe(200);
		expect(res.headers.get("mcp-session-id")).toBeTruthy();
		expect(await res.text()).toContain('"name":"focus-mcp"');
	});

	it("refuses a request without a valid token", async () => {
		h.state.auth = null;
		const res = await initialize();
		expect(res.status).toBe(401);
		expect(res.headers.get("mcp-session-id")).toBeNull();
		expect(await res.json()).toEqual({
			jsonrpc: "2.0",
			error: { code: -32001, message: "Unauthorized" },
			id: null,
		});
	});

	it("refuses a request body over 1 MiB", async () => {
		const res = await initialize("x".repeat(1024 * 1024));
		expect(res.status).toBe(413);
	});
});

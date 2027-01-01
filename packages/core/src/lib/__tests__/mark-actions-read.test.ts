import { describe, expect, it, vi } from "vitest";
import { createRecordingDb } from "./helpers/recording-db";

const h = vi.hoisted(() => ({ db: undefined as unknown }));

vi.mock("../../db", () => ({ getDb: () => h.db }));

import { markActionsRead } from "../actions";
import { actionTools } from "../mcp/tools/actions";

const IDS = [
	"11111111-1111-4111-8111-111111111111",
	"22222222-2222-4222-8222-222222222222",
];

function useDb(results: unknown[]) {
	const recording = createRecordingDb(results);
	h.db = recording.db;
	return recording.queries;
}

const onlyTheUsersEntries = {
	op: "update",
	table: "actions",
	where: '("actions"."id" in ($1, $2) and "actions"."user_id" = $3)',
	params: [...IDS, "user-1"],
};

describe("markActionsRead", () => {
	it("marks only the user's own activity entries and returns how many", async () => {
		const queries = useDb([[{ id: IDS[0] }]]);

		expect(await markActionsRead(IDS, "user-1")).toBe(1);

		expect(queries).toMatchObject([onlyTheUsersEntries]);
	});
});

describe("focus_mark_actions_read", () => {
	it("marks only the caller's own entries and counts only those", async () => {
		const queries = useDb([[{ id: IDS[0] }]]);
		const tool = actionTools.find((t) => t.name === "focus_mark_actions_read");
		if (!tool) throw new Error("no tool focus_mark_actions_read");

		const res = await tool.handler(
			{ ids: IDS } as never,
			{ user: { id: "user-1" } } as never,
		);

		expect(JSON.parse(res.content[0].text as string)).toEqual({
			success: true,
			data: { markedCount: 1 },
		});
		expect(queries).toMatchObject([onlyTheUsersEntries]);
	});
});

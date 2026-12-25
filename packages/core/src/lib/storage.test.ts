import { beforeEach, describe, expect, it, vi } from "vitest";
import { searchTasks } from "./storage";

// Let's create a robust mock for drizzle-orm's fluent interface
const mockWhere = vi.fn().mockReturnThis();
const mockOrderBy = vi.fn().mockReturnThis();
const mockLimit = vi.fn().mockReturnValue([]);
const mockOffset = vi.fn().mockReturnThis();
const mockFrom = vi.fn().mockReturnValue({
	where: mockWhere,
	orderBy: mockOrderBy,
	limit: mockLimit,
	offset: mockOffset,
});
const mockSelect = vi.fn().mockReturnValue({
	from: mockFrom,
});

vi.mock("../db", () => ({
	getDb: () => ({
		select: mockSelect,
	}),
}));

// We mock drizzle-orm conditions to easily inspect them
vi.mock("drizzle-orm", () => {
	const mockSql = (strings: TemplateStringsArray, ...values: unknown[]) => ({
		type: "sql",
		strings,
		values,
	});
	(mockSql as unknown as { join: (arr: unknown[]) => unknown }).join = (
		arr: unknown[],
	) => ({ type: "sql.join", arr });

	return {
		and: (...args: unknown[]) => ({ type: "and", args }),
		or: (...args: unknown[]) => ({ type: "or", args }),
		eq: (col: unknown, val: unknown) => ({ type: "eq", col, val }),
		ne: (col: unknown, val: unknown) => ({ type: "ne", col, val }),
		inArray: (col: unknown, val: unknown) => ({ type: "inArray", col, val }),
		notInArray: (col: unknown, val: unknown) => ({
			type: "notInArray",
			col,
			val,
		}),
		lt: (col: unknown, val: unknown) => ({ type: "lt", col, val }),
		lte: (col: unknown, val: unknown) => ({ type: "lte", col, val }),
		gt: (col: unknown, val: unknown) => ({ type: "gt", col, val }),
		gte: (col: unknown, val: unknown) => ({ type: "gte", col, val }),
		sql: mockSql,
		desc: (col: unknown) => ({ type: "desc", col }),
		asc: (col: unknown) => ({ type: "asc", col }),
		count: () => ({ type: "count" }),
		not: (cond: unknown) => ({ type: "not", cond }),
	};
});

describe("storage.ts - searchTasks", () => {
	const mockUserId = "user-123";

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("Test Case 1: passing lastActionType pushes the subquery condition", async () => {
		await searchTasks(mockUserId, { lastActionType: ["processed"] });

		// We just want to check that `inArray` was called pushing the subquery
		// Since searchTasks dynamically builds the condition array,
		// we verify the `where` method got our mocked `and` conditions.
		expect(mockSelect).toHaveBeenCalled();
		expect(mockWhere).toHaveBeenCalled();

		const whereArgs = mockWhere.mock.calls[0][0];
		expect(whereArgs.type).toBe("and");

		// Look for the inArray condition inside the `and` arguments
		const hasInArrayCondition = whereArgs.args.some(
			(arg: any) => arg && arg.type === "inArray",
		);
		expect(hasInArrayCondition).toBe(true);
	});

	it("Test Case 2 & 3: combines lastActionType with overdue date filter", async () => {
		await searchTasks(mockUserId, {
			lastActionType: ["processed"],
			dueDateStr: "overdue",
		});

		expect(mockWhere).toHaveBeenCalled();
		const whereArgs = mockWhere.mock.calls[0][0];

		// The `and` should contain our dueDate logic (lt and eq) and our inArray subquery
		const args = whereArgs.args;
		const hasInArrayCondition = args.some(
			(arg: any) => arg && arg.type === "inArray",
		);
		expect(hasInArrayCondition).toBe(true);

		// For overdue, it generates an AND condition inside the main AND
		const hasOverdueCondition = args.some(
			(arg: any) => arg && arg.type === "and", // the nested AND for due_date < today AND completed = false
		);
		expect(hasOverdueCondition).toBe(true);
	});

	it('status "all" adds no status condition', async () => {
		await searchTasks(mockUserId, { status: "all" });
		const types = mockWhere.mock.calls[0][0].args.map((a: any) => a?.type);
		expect(types).toEqual(["eq"]);
	});

	it("the Cold listing matches status cold only, so an archived task is not in it", async () => {
		await searchTasks(mockUserId, { status: ["cold"] });
		const conditions = mockWhere.mock.calls[0][0].args;
		const status = conditions.find((a: any) => a?.type === "inArray");
		expect(status.val).toEqual(["cold"]);
		expect(status.val).not.toContain("archived");
	});

	it("no status keeps the default that hides cold and archived", async () => {
		await searchTasks(mockUserId, {});
		const cond = mockWhere.mock.calls[0][0].args.find(
			(a: any) => a?.type === "notInArray",
		);
		expect(cond.val).toEqual(["cold", "archived"]);
	});

	it("applies offset and id as the final sort key", async () => {
		await searchTasks(mockUserId, { limit: 5, offset: 10 });
		expect(mockOffset).toHaveBeenCalledWith(10);
		expect(mockLimit).toHaveBeenCalledWith(5);
		expect(mockOrderBy.mock.calls[0]).toHaveLength(3);
	});
});

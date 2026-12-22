import { getTableName, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";

/**
 * A fake drizzle db that records every query instead of running it, so tests
 * can assert on the real SQL conditions (which table, which WHERE, which
 * params) without a database. Each awaited query consumes the next entry of
 * `results`, in order.
 */
export interface RecordedQuery {
	op: "select" | "insert" | "update" | "delete";
	table: string;
	values?: unknown;
	/** Rendered WHERE clause, e.g. `("habits"."id" = $1 and "habits"."user_id" = $2)`. */
	where?: string;
	params?: unknown[];
	/** Rendered ORDER BY, e.g. `"habits"."order_num" asc, "habits"."created_at" asc`. */
	orderBy?: string;
	/** Set by `onConflictDoNothing`: the column names of the conflict target. */
	onConflictDoNothing?: string[];
	/** Set when the transaction the query ran in threw: Postgres would undo it. */
	rolledBack?: true;
}

const dialect = new PgDialect();

export function createRecordingDb(results: unknown[] = []) {
	const queries: RecordedQuery[] = [];
	const queue = [...results];

	function builder(op: RecordedQuery["op"], initialTable?: unknown) {
		const record: RecordedQuery = {
			op,
			table: initialTable ? getTableName(initialTable as never) : "",
		};
		const chain: Record<string, unknown> = {};
		const self = () => chain;
		chain.from = (table: unknown) => {
			record.table = getTableName(table as never);
			return chain;
		};
		chain.values = (values: unknown) => {
			record.values = values;
			return chain;
		};
		chain.set = (values: unknown) => {
			record.values = values;
			return chain;
		};
		chain.where = (cond: SQL | undefined) => {
			if (cond) {
				const q = dialect.sqlToQuery(cond);
				record.where = q.sql;
				record.params = q.params;
			}
			return chain;
		};
		chain.onConflictDoNothing = (config?: {
			target?: Array<{ name: string }> | { name: string };
		}) => {
			const target = config?.target;
			const columns = Array.isArray(target) ? target : target ? [target] : [];
			record.onConflictDoNothing = columns.map((c) => c.name);
			return chain;
		};
		chain.orderBy = (...clauses: SQL[]) => {
			record.orderBy = clauses
				.map((clause) => dialect.sqlToQuery(clause).sql)
				.join(", ");
			return chain;
		};
		chain.limit = self;
		chain.returning = self;
		// biome-ignore lint/suspicious/noThenProperty: drizzle query builders are thenables; the fake must be awaitable the same way
		chain.then = (
			resolve: (v: unknown) => unknown,
			reject: (e: unknown) => unknown,
		) => {
			queries.push(record);
			try {
				return Promise.resolve(queue.shift() ?? []).then(resolve, reject);
			} catch (e) {
				return Promise.reject(e).then(resolve, reject);
			}
		};
		return chain;
	}

	const db = {
		select: () => builder("select"),
		insert: (table: unknown) => builder("insert", table),
		update: (table: unknown) => builder("update", table),
		delete: (table: unknown) => builder("delete", table),
		transaction: async (cb: (tx: unknown) => Promise<unknown>) => {
			const start = queries.length;
			try {
				return await cb(db);
			} catch (error) {
				// A throwing transaction commits nothing, so its writes are marked.
				for (const query of queries.slice(start)) query.rolledBack = true;
				throw error;
			}
		},
	};

	return { db, queries };
}

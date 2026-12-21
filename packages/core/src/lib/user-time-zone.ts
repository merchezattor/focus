import { userToday } from "./local-dates";

/**
 * Focus is single-user, so the server has one user timezone, set by
 * `FOCUS_TIMEZONE`. MCP tools have no client to send a local date, so they
 * judge "today" here (ADR 0006 §3). The web client still sends its own.
 */
export const DEFAULT_TIME_ZONE = "Asia/Bangkok";

export class InvalidTimeZoneError extends Error {
	constructor(value: string) {
		super(`FOCUS_TIMEZONE "${value}" is not a valid IANA timezone`);
		this.name = "InvalidTimeZoneError";
	}
}

type Env = Record<string, string | undefined>;

/** The configured timezone. Read on every call, never cached. */
export function userTimeZone(env: Env = process.env): string {
	const value = env.FOCUS_TIMEZONE?.trim();
	if (!value) return DEFAULT_TIME_ZONE;
	try {
		new Intl.DateTimeFormat("en-CA", { timeZone: value });
	} catch {
		throw new InvalidTimeZoneError(value);
	}
	return value;
}

/** The user's local date now, in the configured timezone. */
export function userTodayNow(
	now: Date = new Date(),
	env: Env = process.env,
): { today: string; timeZone: string } {
	const timeZone = userTimeZone(env);
	return { today: userToday(now, timeZone), timeZone };
}

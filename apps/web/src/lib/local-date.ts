import { format } from "date-fns";

/**
 * The user's local calendar date as YYYY-MM-DD, from the device timezone.
 * Local midnight is the cutoff. The server never computes this: it takes the
 * date the client sends (ADR 0006).
 */
export function toLocalDateString(date: Date = new Date()): string {
	return format(date, "yyyy-MM-dd");
}

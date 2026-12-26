import type { Vacation } from "@/types";

/**
 * The Vacation that includes `date` (a local date YYYY-MM-DD), or undefined.
 * Both ends are included. Dates compare as strings because they sort like the
 * days they name. Overlaps are refused (ADR 0009), so at most one matches.
 * Written here rather than imported from core's `overlapsRange`: that module
 * reads the database and cannot go into the web bundle.
 */
export function vacationOn(
	vacations: readonly Vacation[],
	date: string,
): Vacation | undefined {
	return vacations.find((v) => v.startDate <= date && date <= v.endDate);
}

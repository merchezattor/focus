import { toast } from "sonner";

/**
 * Make (`checking`) or undo the Check-in of one Habit on `date`. `today` is
 * the device's local date, which the server judges `date` against: it never
 * uses its own clock (ADR 0006). Rejects when the server refuses.
 */
export async function sendCheckIn({
	habitId,
	date,
	today,
	checking,
}: {
	habitId: string;
	date: string;
	today: string;
	checking: boolean;
}): Promise<void> {
	const res = checking
		? await fetch("/api/habits/check-ins", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ habitId, date, today }),
			})
		: await fetch(
				`/api/habits/check-ins?habitId=${encodeURIComponent(habitId)}&date=${date}&today=${today}`,
				{ method: "DELETE" },
			);
	if (!res.ok) throw new Error("Check-in request failed");
}

/** Log a failed `sendCheckIn` and tell the user which action failed. */
export function reportCheckInFailure(error: unknown, checking: boolean): void {
	console.error(error);
	toast.error(checking ? "Failed to save Check-in" : "Failed to undo Check-in");
}

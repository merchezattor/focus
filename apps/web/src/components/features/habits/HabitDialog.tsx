"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toLocalDateString } from "@/lib/local-date";
import type { Goal, Habit, HabitStatus } from "@/types";
import { EmojiPicker } from "./EmojiPicker";

const NO_GOAL = "none";

export const HABIT_STATUS_OPTIONS: { value: HabitStatus; label: string }[] = [
	{ value: "working", label: "Working" },
	{ value: "frozen", label: "Frozen" },
	{ value: "archived", label: "Archived" },
];

interface HabitDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	goals: Goal[];
	/** When set, the dialog edits this Habit. Otherwise it creates one. */
	habitToEdit?: Habit | null;
}

export function HabitDialog({
	open,
	onOpenChange,
	goals,
	habitToEdit,
}: HabitDialogProps) {
	const router = useRouter();
	const [title, setTitle] = useState("");
	const [emoji, setEmoji] = useState("");
	const [description, setDescription] = useState("");
	const [goalId, setGoalId] = useState(NO_GOAL);
	const [status, setStatus] = useState<HabitStatus>("working");
	const [isLoading, setIsLoading] = useState(false);

	useEffect(() => {
		if (!open) return;
		setTitle(habitToEdit?.title ?? "");
		setEmoji(habitToEdit?.emoji ?? "");
		setDescription(habitToEdit?.description ?? "");
		setGoalId(habitToEdit?.goalId ?? NO_GOAL);
		setStatus(habitToEdit?.status ?? "working");
	}, [open, habitToEdit]);

	const canSubmit = title.trim() !== "" && emoji !== "";

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!canSubmit) return;
		setIsLoading(true);

		try {
			if (habitToEdit) {
				// Send only what changed. A status change carries the user's local
				// date, which becomes the Freeze period start or end.
				const body: Record<string, unknown> = { id: habitToEdit.id };
				if (title.trim() !== habitToEdit.title) body.title = title.trim();
				if (emoji !== habitToEdit.emoji) body.emoji = emoji;
				if (description !== (habitToEdit.description ?? "")) {
					body.description = description === "" ? null : description;
				}
				const newGoalId = goalId === NO_GOAL ? null : goalId;
				if (newGoalId !== (habitToEdit.goalId ?? null)) {
					body.goalId = newGoalId;
				}
				if (status !== habitToEdit.status) {
					body.status = status;
					body.localDate = toLocalDateString();
				}

				if (Object.keys(body).length > 1) {
					const res = await fetch("/api/habits", {
						method: "PUT",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify(body),
					});
					if (!res.ok) throw new Error("Failed to update habit");
				}
				toast.success("Habit updated");
			} else {
				const body: Record<string, unknown> = {
					title: title.trim(),
					emoji,
				};
				if (description !== "") body.description = description;
				if (goalId !== NO_GOAL) body.goalId = goalId;

				const res = await fetch("/api/habits", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				});
				if (!res.ok) throw new Error("Failed to create habit");
				toast.success("Habit created");
			}

			onOpenChange(false);
			router.refresh();
		} catch (error) {
			toast.error(
				habitToEdit ? "Failed to update habit" : "Failed to create habit",
			);
			console.error(error);
		} finally {
			setIsLoading(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			{/* No taller than the screen: the fields scroll and the buttons stay in view. */}
			<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col">
				<DialogTitle>{habitToEdit ? "Edit Habit" : "Add Habit"}</DialogTitle>
				<DialogDescription className="sr-only">
					{habitToEdit ? "Edit an existing habit" : "Create a new habit"}
				</DialogDescription>
				<form onSubmit={handleSubmit} className="flex min-h-0 flex-col gap-4">
					<div
						data-testid="habit-dialog-fields"
						className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1"
					>
						<div className="space-y-2">
							<label className="text-sm font-medium" htmlFor="habit-title">
								Title
							</label>
							<Input
								id="habit-title"
								placeholder="Habit title"
								value={title}
								onChange={(e) => setTitle(e.target.value)}
								required
							/>
						</div>

						<div className="space-y-2">
							<span className="text-sm font-medium">Emoji</span>
							<EmojiPicker
								value={emoji}
								onChange={setEmoji}
								currentEmoji={habitToEdit?.emoji}
							/>
						</div>

						<div className="space-y-2">
							<label
								className="text-sm font-medium"
								htmlFor="habit-description"
							>
								Description
							</label>
							<Textarea
								id="habit-description"
								placeholder="Description (optional)"
								value={description}
								onChange={(e) => setDescription(e.target.value)}
							/>
						</div>

						<div className="grid grid-cols-2 gap-4">
							<div className="space-y-2">
								<span className="text-sm font-medium">Goal</span>
								<Select value={goalId} onValueChange={setGoalId}>
									<SelectTrigger className="w-full" aria-label="Goal">
										<SelectValue placeholder="No Goal" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={NO_GOAL}>No Goal</SelectItem>
										{goals.map((g) => (
											<SelectItem key={g.id} value={g.id}>
												{g.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>

							{habitToEdit && (
								<div className="space-y-2">
									<span className="text-sm font-medium">Status</span>
									<Select
										value={status}
										onValueChange={(v) => setStatus(v as HabitStatus)}
									>
										<SelectTrigger className="w-full" aria-label="Status">
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{HABIT_STATUS_OPTIONS.map((o) => (
												<SelectItem key={o.value} value={o.value}>
													{o.label}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
							)}
						</div>
					</div>

					<div
						data-testid="habit-dialog-actions"
						className="flex shrink-0 justify-end gap-2 pt-2"
					>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={isLoading || !canSubmit}>
							{isLoading ? "Saving..." : habitToEdit ? "Save" : "Create Habit"}
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
}

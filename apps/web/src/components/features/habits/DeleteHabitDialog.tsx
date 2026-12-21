"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Habit } from "@/types";

interface DeleteHabitDialogProps {
	habit: Habit | null;
	onOpenChange: (open: boolean) => void;
}

/** Hard delete behind a confirm. Archive is the normal way to retire a Habit. */
export function DeleteHabitDialog({
	habit,
	onOpenChange,
}: DeleteHabitDialogProps) {
	const router = useRouter();
	const [isDeleting, setIsDeleting] = useState(false);

	const handleDelete = async (e: React.MouseEvent) => {
		e.preventDefault();
		if (!habit) return;
		setIsDeleting(true);
		try {
			const res = await fetch(
				`/api/habits?id=${encodeURIComponent(habit.id)}`,
				{ method: "DELETE" },
			);
			if (!res.ok) throw new Error("Failed to delete habit");
			toast.success("Habit deleted");
			onOpenChange(false);
			router.refresh();
		} catch (error) {
			toast.error("Failed to delete habit");
			console.error(error);
		} finally {
			setIsDeleting(false);
		}
	};

	return (
		<AlertDialog open={!!habit} onOpenChange={onOpenChange}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>Delete habit?</AlertDialogTitle>
					<AlertDialogDescription>
						{habit &&
							`Delete "${habit.title}"? This also removes its Freeze periods and cannot be undone. Archive it instead to keep its history.`}
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
					<AlertDialogAction onClick={handleDelete} disabled={isDeleting}>
						Delete
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

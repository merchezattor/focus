"use client";

import { useAtom } from "jotai";
import { milestoneToEditAtom } from "@/lib/atoms";
import type { Goal, Project } from "@/types";
import { AddMilestoneDialog } from "./AddMilestoneDialog";

export function GlobalEditMilestoneDialog({
	goals,
	projects,
}: {
	goals?: Goal[];
	projects?: Project[];
}) {
	const [milestoneToEdit, setMilestoneToEdit] = useAtom(milestoneToEditAtom);

	return (
		<AddMilestoneDialog
			open={!!milestoneToEdit}
			onOpenChange={(open) => {
				if (!open) setMilestoneToEdit(null);
			}}
			milestoneToEdit={milestoneToEdit}
			goals={goals}
			projects={projects}
		/>
	);
}

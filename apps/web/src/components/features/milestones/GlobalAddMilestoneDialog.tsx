"use client";

import { useAtom } from "jotai";
import { isAddMilestoneOpenAtom } from "@/lib/atoms";
import type { Goal, Project } from "@/types";
import { AddMilestoneDialog } from "./AddMilestoneDialog";

export function GlobalAddMilestoneDialog({
	goals,
	projects,
}: {
	goals?: Goal[];
	projects?: Project[];
}) {
	const [isOpen, setIsOpen] = useAtom(isAddMilestoneOpenAtom);

	return (
		<AddMilestoneDialog
			open={isOpen}
			onOpenChange={setIsOpen}
			goals={goals}
			projects={projects}
		/>
	);
}

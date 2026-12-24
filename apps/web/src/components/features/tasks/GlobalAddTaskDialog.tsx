"use client";

import { useAtom, useSetAtom } from "jotai";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AddTaskDialog } from "@/components/features/tasks/AddTaskDialog";
import { isAddTaskOpenAtom, tasksAtom } from "@/lib/atoms";
import type { Project } from "@/types";

export function GlobalAddTaskDialog({ projects }: { projects: Project[] }) {
	const [isOpen, setIsOpen] = useAtom(isAddTaskOpenAtom);
	const setTasks = useSetAtom(tasksAtom);
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();

	const defaultProjectId = searchParams.get("project") || undefined;
	const defaultStatus = pathname === "/backlog" ? "cold" : undefined;

	return (
		<AddTaskDialog
			open={isOpen}
			onOpenChange={setIsOpen}
			projects={projects}
			defaultProjectId={defaultProjectId}
			defaultStatus={defaultStatus}
			onOptimisticAdd={(task) => setTasks((prev) => [task, ...prev])}
			// Refreshes every query, so the Backlog table and the counts follow.
			onTaskCreated={() => router.refresh()}
			trigger={null}
		/>
	);
}

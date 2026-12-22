"use client";

import { useMemo } from "react";
import type { Goal, Project } from "@/types";
import { GroupedPicker } from "./GroupedPicker";
import { buildParentSections, decodeTarget } from "./parentOptions";

interface ParentPickerProps {
	/** Encoded value: "none" | "goal:<uuid>" | "project:<uuid>" */
	value: string;
	onValueChange: (value: string) => void;
	goals?: Goal[];
	projects?: Project[];
	/** The project being edited. It and its descendants cannot be its parent. */
	editingProjectId?: string;
}

// Stable defaults so the memos below don't recompute on every render.
const NO_GOALS: Goal[] = [];
const NO_PROJECTS: Project[] = [];

export function ParentPicker({
	value,
	onValueChange,
	goals = NO_GOALS,
	projects = NO_PROJECTS,
	editingProjectId,
}: ParentPickerProps) {
	const sections = useMemo(
		() =>
			buildParentSections({ goals, projects, editingProjectId }).map(
				(section) =>
					section.label === "No Parent"
						? { ...section, hideHeading: true }
						: section,
			),
		[goals, projects, editingProjectId],
	);

	// Look the selection up in the full lists, so a parent that sits in a lower
	// section (or is otherwise not offered) still displays.
	const selectedLabel = useMemo(() => {
		if (value === "none") return "No Parent";
		const target = decodeTarget(value);
		if (target?.type === "goal") {
			return goals.find((g) => g.id === target.id)?.name;
		}
		if (target?.type === "project") {
			return projects.find((p) => p.id === target.id)?.name;
		}
		return undefined;
	}, [value, goals, projects]);

	return (
		<GroupedPicker
			sections={sections}
			isSelected={(optionValue) => value === optionValue}
			onSelect={onValueChange}
			ariaLabel="Parent"
			triggerLabel={selectedLabel ?? "Select parent (optional)"}
			searchPlaceholder="Search parent..."
			emptyText="No parent found."
		/>
	);
}

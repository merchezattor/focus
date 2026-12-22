"use client";

import { useMemo } from "react";
import { GroupedPicker } from "@/components/features/projects/GroupedPicker";
import {
	buildParentSections,
	decodeTarget,
} from "@/components/features/projects/parentOptions";
import type { Goal, Project } from "@/types";

interface LinkedToPickerProps {
	/** Encoded values: "goal:<uuid>" | "project:<uuid>" */
	value: string[];
	onValueChange: (value: string[]) => void;
	goals: Goal[];
	projects: Project[];
}

/**
 * Multi-select of the Goals, Projects and Groups a Milestone is linked to. It
 * is the grouped, searchable list of ADR 0001 without "No Parent": zero links
 * is simply an empty selection. A Milestone can't form a cycle, so no project
 * is hidden.
 */
export function LinkedToPicker({
	value,
	onValueChange,
	goals,
	projects,
}: LinkedToPickerProps) {
	const sections = useMemo(
		() => buildParentSections({ goals, projects, includeNoParent: false }),
		[goals, projects],
	);

	const triggerLabel = useMemo(() => {
		const names = value
			.map((encoded) => {
				const target = decodeTarget(encoded);
				if (target?.type === "goal") {
					return goals.find((g) => g.id === target.id)?.name;
				}
				if (target?.type === "project") {
					return projects.find((p) => p.id === target.id)?.name;
				}
				return undefined;
			})
			.filter((name): name is string => Boolean(name));
		return names.length > 0
			? names.join(", ")
			: "Select goals or projects (optional)";
	}, [value, goals, projects]);

	const toggle = (optionValue: string) =>
		onValueChange(
			value.includes(optionValue)
				? value.filter((v) => v !== optionValue)
				: [...value, optionValue],
		);

	return (
		<GroupedPicker
			sections={sections}
			isSelected={(optionValue) => value.includes(optionValue)}
			onSelect={toggle}
			closeOnSelect={false}
			ariaLabel="Linked to"
			triggerLabel={triggerLabel}
			searchPlaceholder="Search goals and projects..."
			emptyText="No goal or project found."
		/>
	);
}

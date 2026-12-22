"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/components/ui/command";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ParentSection } from "./parentOptions";

interface GroupedPickerProps {
	/** From `buildParentSections`: the grouping and order of ADR 0001. */
	sections: ParentSection[];
	isSelected: (value: string) => boolean;
	onSelect: (value: string) => void;
	/** Single-select pickers close on pick; a multi-select stays open. */
	closeOnSelect?: boolean;
	ariaLabel: string;
	triggerLabel: string;
	searchPlaceholder: string;
	emptyText: string;
}

/** Match on the option's name only, not on its encoded value. */
function matchByName(_value: string, search: string, keywords?: string[]) {
	const haystack = (keywords ?? []).join(" ").toLowerCase();
	return haystack.includes(search.trim().toLowerCase()) ? 1 : 0;
}

/**
 * The searchable, grouped combobox of ADR 0001. The Parent picker and the
 * Milestone "Linked to" picker both render through it.
 */
export function GroupedPicker({
	sections,
	isSelected,
	onSelect,
	closeOnSelect = true,
	ariaLabel,
	triggerLabel,
	searchPlaceholder,
	emptyText,
}: GroupedPickerProps) {
	const [open, setOpen] = useState(false);

	return (
		// modal: the picker renders inside a Dialog, whose scroll lock cancels
		// wheel/touch events on portaled content outside the dialog. A modal
		// Popover takes its own scroll lock, so the list can scroll.
		<Popover open={open} onOpenChange={setOpen} modal>
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="outline"
					role="combobox"
					aria-label={ariaLabel}
					aria-expanded={open}
					className="w-full justify-between font-normal"
				>
					{/* w-0 flex-1: the label adds nothing to the trigger's min-content width, so a long list of names truncates instead of widening the dialog. */}
					<span className="w-0 min-w-0 flex-1 truncate text-left">
						{triggerLabel}
					</span>
					<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
				</Button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className="w-(--radix-popover-trigger-width) p-0"
			>
				<Command filter={matchByName}>
					<CommandInput placeholder={searchPlaceholder} />
					<CommandList>
						<CommandEmpty>{emptyText}</CommandEmpty>
						{sections.map((section) => (
							<CommandGroup
								key={section.label}
								heading={section.hideHeading ? undefined : section.label}
							>
								{section.options.map((option) => (
									<CommandItem
										key={option.value}
										value={option.value}
										keywords={[option.label]}
										onSelect={() => {
											onSelect(option.value);
											if (closeOnSelect) setOpen(false);
										}}
									>
										{option.color && (
											<span
												className="h-2 w-2 shrink-0 rounded-full"
												style={{ backgroundColor: option.color }}
											/>
										)}
										<span className="truncate">{option.label}</span>
										<Check
											className={cn(
												"ml-auto",
												isSelected(option.value) ? "opacity-100" : "opacity-0",
											)}
										/>
									</CommandItem>
								))}
							</CommandGroup>
						))}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}

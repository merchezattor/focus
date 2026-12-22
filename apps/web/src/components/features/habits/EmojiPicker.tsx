"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";
import { HABIT_EMOJI_THEMES } from "./habit-emojis";

const LISTED_EMOJI = new Set(
	HABIT_EMOJI_THEMES.flatMap((t) => t.emojis.map((e) => e.emoji)),
);

interface EmojiPickerProps {
	value: string;
	onChange: (emoji: string) => void;
	/**
	 * The emoji the Habit has now. When the list lacks it (set through MCP, say),
	 * it gets a first "Current" tile, so it stays selectable after another pick.
	 */
	currentEmoji?: string;
}

function EmojiButton({
	emoji,
	name,
	selected,
	onSelect,
}: {
	emoji: string;
	name: string;
	selected: boolean;
	onSelect: (emoji: string) => void;
}) {
	return (
		<button
			type="button"
			aria-label={name}
			title={name}
			aria-pressed={selected}
			onClick={() => onSelect(emoji)}
			className={cn(
				"flex h-9 w-9 items-center justify-center rounded-md border-2 text-lg transition-all hover:bg-muted",
				selected ? "border-primary" : "border-transparent",
			)}
		>
			<span aria-hidden="true">{emoji}</span>
		</button>
	);
}

function Section({
	id,
	title,
	children,
}: {
	id: string;
	title: string;
	children: React.ReactNode;
}) {
	return (
		<div role="group" aria-labelledby={id} className="space-y-1">
			<h3 id={id} className="text-xs font-medium text-muted-foreground">
				{title}
			</h3>
			<div className="flex flex-wrap gap-1">{children}</div>
		</div>
	);
}

export function EmojiPicker({
	value,
	onChange,
	currentEmoji,
}: EmojiPickerProps) {
	const idPrefix = useId();
	const showCurrent =
		currentEmoji !== undefined &&
		currentEmoji !== "" &&
		!LISTED_EMOJI.has(currentEmoji);

	return (
		// A bounded height, so that on a phone the list scrolls here and the
		// dialog's buttons stay in view.
		<div
			role="group"
			aria-label="Emoji"
			data-testid="emoji-picker"
			className="max-h-48 space-y-3 overflow-y-auto overscroll-contain rounded-md border p-2 sm:max-h-64"
		>
			{showCurrent && (
				<Section id={`${idPrefix}-current`} title="Current">
					<EmojiButton
						emoji={currentEmoji}
						name={`Current emoji ${currentEmoji}`}
						selected={value === currentEmoji}
						onSelect={onChange}
					/>
				</Section>
			)}
			{HABIT_EMOJI_THEMES.map((theme, i) => (
				<Section
					key={theme.theme}
					id={`${idPrefix}-theme-${i}`}
					title={theme.theme}
				>
					{theme.emojis.map(({ emoji, name }) => (
						<EmojiButton
							key={emoji}
							emoji={emoji}
							name={name}
							selected={value === emoji}
							onSelect={onChange}
						/>
					))}
				</Section>
			))}
		</div>
	);
}

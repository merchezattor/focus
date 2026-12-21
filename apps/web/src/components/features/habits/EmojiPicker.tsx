"use client";

import { cn } from "@/lib/utils";

export const HABIT_EMOJIS = [
	"🧘",
	"📚",
	"🏃",
	"💪",
	"💧",
	"🥗",
	"😴",
	"✍️",
	"🎸",
	"🎨",
	"🧹",
	"🌱",
	"☀️",
	"🧠",
	"🚴",
	"🏊",
	"🦷",
	"💊",
	"🙏",
	"📵",
	"💻",
	"🗣️",
	"🧘‍♀️",
	"🐕",
];

interface EmojiPickerProps {
	value: string;
	onChange: (emoji: string) => void;
}

export function EmojiPicker({ value, onChange }: EmojiPickerProps) {
	return (
		<div className="flex flex-wrap gap-1">
			{HABIT_EMOJIS.map((emoji) => (
				<button
					key={emoji}
					type="button"
					aria-label={emoji}
					aria-pressed={value === emoji}
					onClick={() => onChange(emoji)}
					className={cn(
						"flex h-9 w-9 items-center justify-center rounded-md border-2 text-lg transition-all hover:bg-muted",
						value === emoji ? "border-primary" : "border-transparent",
					)}
				>
					{emoji}
				</button>
			))}
		</div>
	);
}

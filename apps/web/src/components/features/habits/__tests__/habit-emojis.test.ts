import { isSingleEmoji } from "@focus/core/types/habit";
import { describe, expect, it } from "vitest";
import { HABIT_EMOJI_THEMES, HABIT_EMOJIS } from "../habit-emojis";

/** The picker's flat list before the themes. It stays offered, so it is spelled out here. */
const PREVIOUS_24 = [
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

const FLAGS = [
	"🇯🇵",
	"🇬🇧",
	"🇺🇸",
	"🇰🇷",
	"🇨🇳",
	"🇪🇸",
	"🇫🇷",
	"🇩🇪",
	"🇮🇹",
	"🇹🇭",
	"🇷🇺",
];

const all = HABIT_EMOJIS;
const glyphs = all.map((e) => e.emoji);

describe("HABIT_EMOJI_THEMES", () => {
	it("lists the flat HABIT_EMOJIS as every theme's emoji, in theme order", () => {
		const expected = HABIT_EMOJI_THEMES.flatMap((t) => [...t.emojis]);
		expect(expected.length).toBeGreaterThan(0);
		expect(HABIT_EMOJIS).toEqual(expected);
	});

	it("names the no-sugar and no-alcohol choices as such", () => {
		const nameOf = (emoji: string) =>
			HABIT_EMOJIS.find((e) => e.emoji === emoji)?.name;
		expect(nameOf("🍬")).toBe("No sugar");
		expect(nameOf("🍺")).toBe("No alcohol");
	});

	it("groups the emoji under the six themes, in order", () => {
		expect(HABIT_EMOJI_THEMES.map((t) => t.title)).toEqual([
			"Sports & fitness",
			"Mind & meditation",
			"Reading & journaling",
			"Food & health",
			"Learning & languages",
			"Home, work & other",
		]);
	});

	it("offers between 80 and 100 emoji, 10 to 20 under each theme", () => {
		expect(all.length).toBeGreaterThanOrEqual(80);
		expect(all.length).toBeLessThanOrEqual(100);
		for (const { emojis } of HABIT_EMOJI_THEMES) {
			expect(emojis.length).toBeGreaterThanOrEqual(10);
			expect(emojis.length).toBeLessThanOrEqual(20);
		}
	});

	it.each(PREVIOUS_24)("still offers %s", (emoji) => {
		expect(glyphs).toContain(emoji);
	});

	it.each(FLAGS)("offers the %s flag", (flag) => {
		expect(glyphs).toContain(flag);
	});

	it("lists no emoji twice", () => {
		expect(new Set(glyphs).size).toBe(glyphs.length);
	});

	it("gives no two emoji the same name, so each can be found by its name", () => {
		const names = all.map((e) => e.name);
		expect(new Set(names).size).toBe(names.length);
		for (const name of names) expect(name.trim()).not.toBe("");
	});

	it.each(glyphs)("accepts %s as a single emoji", (emoji) => {
		expect(isSingleEmoji(emoji)).toBe(true);
	});
});

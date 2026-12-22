export interface HabitEmoji {
	emoji: string;
	/** What a screen reader says for the button, and its tooltip. Unique across the list. */
	name: string;
}

export interface HabitEmojiTheme {
	title: string;
	emojis: readonly HabitEmoji[];
}

/**
 * The emoji the Habit dialog offers, under theme headers. The server accepts any
 * single emoji (`isSingleEmoji`), so this list is a curated convenience, not a
 * limit: a Habit set elsewhere (MCP) keeps its emoji.
 */
export const HABIT_EMOJI_THEMES: readonly HabitEmojiTheme[] = [
	{
		title: "Sports & fitness",
		emojis: [
			{ emoji: "🏃", name: "Running" },
			{ emoji: "💪", name: "Strength" },
			{ emoji: "🏋️", name: "Weightlifting" },
			{ emoji: "🚴", name: "Cycling" },
			{ emoji: "🏊", name: "Swimming" },
			{ emoji: "🧘‍♀️", name: "Yoga" },
			{ emoji: "🤸", name: "Stretching" },
			{ emoji: "🚶", name: "Walking" },
			{ emoji: "🥾", name: "Hiking" },
			{ emoji: "🧗", name: "Climbing" },
			{ emoji: "⚽", name: "Football" },
			{ emoji: "🏀", name: "Basketball" },
			{ emoji: "🎾", name: "Tennis" },
			{ emoji: "🥊", name: "Boxing" },
			{ emoji: "🥋", name: "Martial arts" },
			{ emoji: "⛷️", name: "Skiing" },
		],
	},
	{
		title: "Mind & meditation",
		emojis: [
			{ emoji: "🧘", name: "Meditation" },
			{ emoji: "🙏", name: "Prayer" },
			{ emoji: "🌬️", name: "Breathing" },
			{ emoji: "😌", name: "Calm" },
			{ emoji: "🕯️", name: "Candle" },
			{ emoji: "🎯", name: "Focus" },
			{ emoji: "☮️", name: "Peace" },
			{ emoji: "💖", name: "Gratitude" },
			{ emoji: "😊", name: "Smile" },
			{ emoji: "🌈", name: "Positivity" },
			{ emoji: "🌙", name: "Wind down" },
			{ emoji: "🛀", name: "Bath" },
		],
	},
	{
		title: "Reading & journaling",
		emojis: [
			{ emoji: "📚", name: "Books" },
			{ emoji: "📖", name: "Reading" },
			{ emoji: "✍️", name: "Writing" },
			{ emoji: "📓", name: "Notebook" },
			{ emoji: "📔", name: "Journal" },
			{ emoji: "🖊️", name: "Pen" },
			{ emoji: "✏️", name: "Pencil" },
			{ emoji: "📝", name: "Notes" },
			{ emoji: "🗒️", name: "Notepad" },
			{ emoji: "📰", name: "Newspaper" },
			{ emoji: "🔖", name: "Bookmark" },
			{ emoji: "🎧", name: "Audiobook" },
		],
	},
	{
		title: "Food & health",
		emojis: [
			{ emoji: "💧", name: "Water" },
			{ emoji: "🥗", name: "Salad" },
			{ emoji: "🍎", name: "Apple" },
			{ emoji: "🍌", name: "Banana" },
			{ emoji: "🥦", name: "Broccoli" },
			{ emoji: "🥕", name: "Carrot" },
			{ emoji: "🍵", name: "Tea" },
			{ emoji: "🍳", name: "Cooking" },
			{ emoji: "🍬", name: "No sugar" },
			{ emoji: "🍺", name: "No alcohol" },
			{ emoji: "🚭", name: "No smoking" },
			{ emoji: "🚫", name: "Quit" },
			{ emoji: "😴", name: "Sleep" },
			{ emoji: "🛌", name: "Bed" },
			{ emoji: "🦷", name: "Teeth" },
			{ emoji: "💊", name: "Vitamins" },
		],
	},
	{
		title: "Learning & languages",
		emojis: [
			{ emoji: "🧠", name: "Brain" },
			{ emoji: "🎓", name: "Graduation" },
			{ emoji: "🗣️", name: "Speaking" },
			{ emoji: "💬", name: "Conversation" },
			{ emoji: "🔤", name: "Alphabet" },
			{ emoji: "🌍", name: "World" },
			{ emoji: "🇯🇵", name: "Japan flag" },
			{ emoji: "🇬🇧", name: "United Kingdom flag" },
			{ emoji: "🇺🇸", name: "United States flag" },
			{ emoji: "🇰🇷", name: "South Korea flag" },
			{ emoji: "🇨🇳", name: "China flag" },
			{ emoji: "🇪🇸", name: "Spain flag" },
			{ emoji: "🇫🇷", name: "France flag" },
			{ emoji: "🇩🇪", name: "Germany flag" },
			{ emoji: "🇮🇹", name: "Italy flag" },
			{ emoji: "🇹🇭", name: "Thailand flag" },
			{ emoji: "🇷🇺", name: "Russia flag" },
		],
	},
	{
		title: "Home, work & other",
		emojis: [
			{ emoji: "🧹", name: "Cleaning" },
			{ emoji: "🧺", name: "Laundry" },
			{ emoji: "🍽️", name: "Dishes" },
			{ emoji: "🌱", name: "Plants" },
			{ emoji: "🪴", name: "Potted plant" },
			{ emoji: "🐕", name: "Dog" },
			{ emoji: "🐈", name: "Cat" },
			{ emoji: "🎸", name: "Guitar" },
			{ emoji: "🎹", name: "Piano" },
			{ emoji: "🎨", name: "Art" },
			{ emoji: "📷", name: "Photography" },
			{ emoji: "💻", name: "Coding" },
			{ emoji: "💰", name: "Money" },
			{ emoji: "📵", name: "Phone-free" },
			{ emoji: "☀️", name: "Early rising" },
			{ emoji: "⏰", name: "Alarm" },
			{ emoji: "📅", name: "Planning" },
		],
	},
];

/** Every offered emoji in one list, in theme order. */
export const HABIT_EMOJIS: readonly HabitEmoji[] = HABIT_EMOJI_THEMES.flatMap(
	(t) => t.emojis,
);

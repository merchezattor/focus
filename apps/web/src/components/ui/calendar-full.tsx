"use client";

import { format, getDay, getDaysInMonth, isSameDay } from "date-fns";
import { atom, useAtom } from "jotai";
import { Check, ChevronLeft, ChevronRight, ChevronsUpDown } from "lucide-react";
import {
	createContext,
	memo,
	type ReactNode,
	useCallback,
	useContext,
	useMemo,
	useState,
} from "react";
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
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";

import { cn } from "@/lib/utils";

export interface CalendarState {
	month: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
	year: number;
}

const monthAtom = atom<CalendarState["month"]>(
	new Date().getMonth() as CalendarState["month"],
);
const yearAtom = atom<CalendarState["year"]>(new Date().getFullYear());

export const useCalendarMonth = () => useAtom(monthAtom);
export const useCalendarYear = () => useAtom(yearAtom);

interface CalendarContextProps {
	locale: Intl.LocalesArgument;
	startDay: number;
}

const CalendarContext = createContext<CalendarContextProps>({
	locale: "en-US",
	startDay: 0,
});

export interface Status {
	id: string;
	name: string;
	color: string;
}

export interface Feature {
	id: string;
	name: string;
	startAt: Date;
	endAt: Date;
	status: Status;
	kind?: "task" | "milestone";
	description?: string;
	dateLabel?: string;
	metaLabel?: string;
}

interface ComboboxProps {
	value: string;
	setValue: (value: string) => void;
	data: {
		value: string;
		label: string;
	}[];
	labels: {
		button: string;
		empty: string;
		search: string;
	};
	className?: string;
}

export const monthsForLocale = (
	localeName: Intl.LocalesArgument,
	monthFormat: Intl.DateTimeFormatOptions["month"] = "long",
) => {
	const format = new Intl.DateTimeFormat(localeName, { month: monthFormat })
		.format;

	return [...new Array(12).keys()].map((m) =>
		format(new Date(Date.UTC(2021, m, 2))),
	);
};

export const daysForLocale = (
	locale: Intl.LocalesArgument,
	startDay: number,
) => {
	const weekdays: string[] = [];
	const baseDate = new Date(2024, 0, startDay);

	for (let i = 0; i < 7; i++) {
		weekdays.push(
			new Intl.DateTimeFormat(locale, { weekday: "short" }).format(baseDate),
		);
		baseDate.setDate(baseDate.getDate() + 1);
	}

	return weekdays;
};

const Combobox = ({
	value,
	setValue,
	data,
	labels,
	className,
}: ComboboxProps) => {
	const [open, setOpen] = useState(false);

	return (
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTrigger asChild>
				<Button
					aria-expanded={open}
					className={cn("w-40 justify-between capitalize", className)}
					variant="outline"
					suppressHydrationWarning
				>
					{value
						? data.find((item) => item.value === value)?.label
						: labels.button}
					<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
				</Button>
			</PopoverTrigger>
			<PopoverContent className="w-40 p-0">
				<Command
					filter={(value, search) => {
						const label = data.find((item) => item.value === value)?.label;

						return label?.toLowerCase().includes(search.toLowerCase()) ? 1 : 0;
					}}
				>
					<CommandInput placeholder={labels.search} />
					<CommandList>
						<CommandEmpty>{labels.empty}</CommandEmpty>
						<CommandGroup>
							{data.map((item) => (
								<CommandItem
									className="capitalize"
									key={item.value}
									onSelect={(currentValue) => {
										setValue(currentValue === value ? "" : currentValue);
										setOpen(false);
									}}
									value={item.value}
								>
									<Check
										className={cn(
											"mr-2 h-4 w-4",
											value === item.value ? "opacity-100" : "opacity-0",
										)}
									/>
									{item.label}
								</CommandItem>
							))}
						</CommandGroup>
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
};

interface OutOfBoundsDayProps {
	day: number;
}

const OutOfBoundsDay = ({ day }: OutOfBoundsDayProps) => (
	<div className="relative h-full w-full bg-secondary p-2 text-muted-foreground text-xs opacity-50">
		{day}
	</div>
);

export interface CalendarBodyProps {
	features: Feature[];
	children: (props: { feature: Feature }) => ReactNode;
	/**
	 * Extra content for each day of the visible month, shown under the day
	 * number and above the day's features. It is not a feature: it does not
	 * count towards the "+N more" limit.
	 */
	renderDay?: (date: Date) => ReactNode;
}

export const CalendarBody = ({
	features,
	children,
	renderDay,
}: CalendarBodyProps) => {
	const [month] = useCalendarMonth();
	const [year] = useCalendarYear();
	const { startDay } = useContext(CalendarContext);

	// Memoize expensive date calculations
	const currentMonthDate = useMemo(
		() => new Date(year, month, 1),
		[year, month],
	);
	const daysInMonth = useMemo(
		() => getDaysInMonth(currentMonthDate),
		[currentMonthDate],
	);
	const firstDay = useMemo(
		() => (getDay(currentMonthDate) - startDay + 7) % 7,
		[currentMonthDate, startDay],
	);

	// Memoize previous month calculations
	const prevMonthData = useMemo(() => {
		const prevMonth = month === 0 ? 11 : month - 1;
		const prevMonthYear = month === 0 ? year - 1 : year;
		const prevMonthDays = getDaysInMonth(new Date(prevMonthYear, prevMonth, 1));
		const prevMonthDaysArray = Array.from(
			{ length: prevMonthDays },
			(_, i) => i + 1,
		);
		return { prevMonthDays, prevMonthDaysArray };
	}, [month, year]);

	// Memoize next month calculations
	const nextMonthData = useMemo(() => {
		const nextMonth = month === 11 ? 0 : month + 1;
		const nextMonthYear = month === 11 ? year + 1 : year;
		const nextMonthDays = getDaysInMonth(new Date(nextMonthYear, nextMonth, 1));
		const nextMonthDaysArray = Array.from(
			{ length: nextMonthDays },
			(_, i) => i + 1,
		);
		return { nextMonthDaysArray };
	}, [month, year]);

	// Memoize features filtering by day to avoid recalculating on every render
	const featuresByDay = useMemo(() => {
		const result: { [day: number]: Feature[] } = {};
		for (let day = 1; day <= daysInMonth; day++) {
			result[day] = features.filter((feature) => {
				return isSameDay(new Date(feature.endAt), new Date(year, month, day));
			});
		}
		return result;
	}, [features, daysInMonth, year, month]);

	const days: ReactNode[] = [];

	for (let i = 0; i < firstDay; i++) {
		const day =
			prevMonthData.prevMonthDaysArray[
				prevMonthData.prevMonthDays - firstDay + i
			];

		if (day) {
			days.push(<OutOfBoundsDay day={day} key={`prev-${i}`} />);
		}
	}

	for (let day = 1; day <= daysInMonth; day++) {
		const featuresForDay = featuresByDay[day] || [];

		days.push(
			<div
				className="relative flex h-full w-full flex-col gap-1 p-2 text-foreground text-xs"
				key={day}
			>
				<span className="font-medium">{day}</span>
				{renderDay?.(new Date(year, month, day))}
				<div className="flex flex-col gap-1 mt-1">
					{featuresForDay.slice(0, 3).map((feature) => children({ feature }))}
				</div>
				{featuresForDay.length > 3 && (
					<span className="block text-muted-foreground text-xs mt-1">
						+{featuresForDay.length - 3} more
					</span>
				)}
			</div>,
		);
	}

	const remainingDays = 7 - ((firstDay + daysInMonth) % 7);
	if (remainingDays < 7) {
		for (let i = 0; i < remainingDays; i++) {
			const day = nextMonthData.nextMonthDaysArray[i];

			if (day) {
				days.push(<OutOfBoundsDay day={day} key={`next-${i}`} />);
			}
		}
	}

	return (
		<div
			className="grid flex-grow grid-cols-7 border-l border-t bg-background"
			style={{ gridAutoRows: "1fr" }}
		>
			{days.map((day, index) => (
				<div
					className={cn(
						"relative overflow-hidden border-b border-r",
						index % 7 === 6 && "border-r-0",
					)}
					key={index}
				>
					{day}
				</div>
			))}
		</div>
	);
};

export interface CalendarDatePickerProps {
	className?: string;
	children: ReactNode;
}

export const CalendarDatePicker = ({
	className,
	children,
}: CalendarDatePickerProps) => (
	<div className={cn("flex items-center gap-1", className)}>{children}</div>
);

export interface CalendarMonthPickerProps {
	className?: string;
}

export const CalendarMonthPicker = ({
	className,
}: CalendarMonthPickerProps) => {
	const [month, setMonth] = useCalendarMonth();
	const { locale } = useContext(CalendarContext);

	// Memoize month data to avoid recalculating date formatting
	const monthData = useMemo(() => {
		return monthsForLocale(locale).map((month, index) => ({
			value: index.toString(),
			label: month,
		}));
	}, [locale]);

	return (
		<Combobox
			className={className}
			data={monthData}
			labels={{
				button: "Select month",
				empty: "No month found",
				search: "Search month",
			}}
			setValue={(value) =>
				setMonth(Number.parseInt(value, 10) as CalendarState["month"])
			}
			value={month.toString()}
		/>
	);
};

export interface CalendarYearPickerProps {
	className?: string;
	start: number;
	end: number;
}

export const CalendarYearPicker = ({
	className,
	start,
	end,
}: CalendarYearPickerProps) => {
	const [year, setYear] = useCalendarYear();

	return (
		<Combobox
			className={className}
			data={Array.from({ length: end - start + 1 }, (_, i) => ({
				value: (start + i).toString(),
				label: (start + i).toString(),
			}))}
			labels={{
				button: "Select year",
				empty: "No year found",
				search: "Search year",
			}}
			setValue={(value) => setYear(Number.parseInt(value, 10))}
			value={year.toString()}
		/>
	);
};

export interface CalendarDatePaginationProps {
	className?: string;
}

export const CalendarDatePagination = ({
	className,
}: CalendarDatePaginationProps) => {
	const [month, setMonth] = useCalendarMonth();
	const [year, setYear] = useCalendarYear();

	const handlePreviousMonth = useCallback(() => {
		if (month === 0) {
			setMonth(11);
			setYear(year - 1);
		} else {
			setMonth((month - 1) as CalendarState["month"]);
		}
	}, [month, year, setMonth, setYear]);

	const handleNextMonth = useCallback(() => {
		if (month === 11) {
			setMonth(0);
			setYear(year + 1);
		} else {
			setMonth((month + 1) as CalendarState["month"]);
		}
	}, [month, year, setMonth, setYear]);

	return (
		<div className={cn("flex items-center gap-2", className)}>
			<Button
				aria-label="Previous month"
				onClick={handlePreviousMonth}
				size="icon"
				variant="ghost"
			>
				<ChevronLeft size={16} />
			</Button>
			<Button
				aria-label="Next month"
				onClick={handleNextMonth}
				size="icon"
				variant="ghost"
			>
				<ChevronRight size={16} />
			</Button>
		</div>
	);
};

export interface CalendarDateProps {
	children: ReactNode;
}

export const CalendarDate = ({ children }: CalendarDateProps) => (
	<div className="flex items-center justify-between p-3">{children}</div>
);

export interface CalendarHeaderProps {
	className?: string;
}

export const CalendarHeader = ({ className }: CalendarHeaderProps) => {
	const { locale, startDay } = useContext(CalendarContext);

	// Memoize days data to avoid recalculating date formatting
	const daysData = useMemo(() => {
		return daysForLocale(locale, startDay);
	}, [locale, startDay]);

	return (
		<div className={cn("grid grid-cols-7 border-b", className)}>
			{daysData.map((day) => (
				<div
					className="p-3 text-center text-muted-foreground font-medium text-xs uppercase tracking-wide"
					key={day}
				>
					{day}
				</div>
			))}
		</div>
	);
};

export interface CalendarItemProps {
	feature: Feature;
	className?: string;
	onClick?: () => void;
}

export const CalendarItem = memo(
	({ feature, className, onClick }: CalendarItemProps) => (
		<Tooltip>
			<TooltipTrigger asChild>
				<div
					onClick={onClick}
					className={cn(
						"flex w-full cursor-pointer items-center gap-2 overflow-hidden rounded-sm px-1.5 py-0.5 transition-colors",
						feature.kind === "milestone"
							? "min-h-6 border border-amber-300/70 bg-amber-50 py-1 text-amber-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] hover:border-amber-400 hover:bg-amber-100 dark:border-amber-700/80 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-900/60"
							: "bg-primary/10 hover:bg-primary/20",
						className,
					)}
				>
					<div
						className={cn(
							"h-1.5 w-1.5 shrink-0 rounded-full",
							feature.kind === "milestone" &&
								"ring-1 ring-black/10 dark:ring-white/15",
						)}
						style={{
							backgroundColor: feature.status.color,
						}}
					/>
					<span
						className={cn(
							"truncate text-[10px] font-medium leading-none",
							feature.kind === "milestone" && "tracking-[0.01em]",
						)}
					>
						{feature.name}
					</span>
				</div>
			</TooltipTrigger>
			<TooltipContent
				side="top"
				sideOffset={8}
				className="max-w-72 rounded-lg border bg-background px-3 py-2 text-foreground shadow-lg"
			>
				<div className="space-y-1.5">
					<div className="flex items-center gap-2">
						<span
							className={cn(
								"inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]",
								feature.kind === "milestone"
									? "bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100"
									: "bg-primary/15 text-primary",
							)}
						>
							{feature.metaLabel ||
								(feature.kind === "milestone" ? "Milestone" : "Task")}
						</span>
						<span className="text-[11px] text-muted-foreground">
							{feature.dateLabel || format(new Date(feature.startAt), "PPP")}
						</span>
					</div>
					<div className="text-sm font-medium leading-snug">{feature.name}</div>
					{feature.description ? (
						<div className="text-xs leading-relaxed text-muted-foreground">
							{feature.description}
						</div>
					) : null}
				</div>
			</TooltipContent>
		</Tooltip>
	),
);

CalendarItem.displayName = "CalendarItem";

export interface CalendarProviderProps {
	locale?: Intl.LocalesArgument;
	startDay?: number;
	children: ReactNode;
	className?: string;
}

export const CalendarProvider = ({
	locale = "en-US",
	startDay = 0,
	children,
	className,
}: CalendarProviderProps) => (
	<CalendarContext.Provider value={{ locale, startDay }}>
		<div className={cn("relative flex flex-col", className)}>{children}</div>
	</CalendarContext.Provider>
);

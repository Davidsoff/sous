import { defined, NO_GROUPS } from './defined';

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DAY_MS = 86_400_000;

// Null when JavaScript would roll the values into another date, like 2026-02-31.
export function calendarDate(year: number, month: number, day: number): Date | null {
	const date = new Date(Date.UTC(year, month - 1, day));
	return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 ? date : null;
}

export function isCalendarDate(text: string): boolean {
	const { year, month, day } = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/v.exec(text)?.groups ?? NO_GROUPS;
	// Without a match, Number(undefined) is NaN and calendarDate gives null.
	return calendarDate(Number(year), Number(month), Number(day)) !== null;
}

export function isIsoWeek(week: string): boolean {
	return /^\d{4}-W\d{2}$/v.test(week) && isoWeek(weekStart(week)) === week;
}

export function parseIsoDate(date: string): Date {
	// Number(undefined) was NaN before; keep that for a text with fewer parts.
	const [y = NaN, m = NaN, d = NaN] = date.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d));
}

export function toIsoDate(date: Date): string {
	return date.toISOString().slice(0, 10);
}

// Monday is 0 and Sunday is 6.
export function isoWeekday(date: Date): number {
	return (date.getUTCDay() + 6) % 7;
}

export function addDays(date: string, days: number): string {
	const d = parseIsoDate(date);
	d.setUTCDate(d.getUTCDate() + days);
	return toIsoDate(d);
}

export function weekdayName(date: string): string {
	return defined(WEEKDAYS[isoWeekday(parseIsoDate(date))]);
}

export function isoWeek(date: string): string {
	const d = parseIsoDate(date);
	d.setUTCDate(d.getUTCDate() - isoWeekday(d) + 3);
	const year = d.getUTCFullYear();
	const firstThursday = new Date(Date.UTC(year, 0, 4));
	firstThursday.setUTCDate(firstThursday.getUTCDate() - isoWeekday(firstThursday) + 3);
	const week = 1 + Math.round((d.getTime() - firstThursday.getTime()) / (7 * DAY_MS));
	return `${String(year)}-W${String(week).padStart(2, '0')}`;
}

export function weekStart(week: string): string {
	const { year, number } = /^(?<year>\d{4})-W(?<number>\d{2})$/v.exec(week)?.groups ?? NO_GROUPS;
	if (year === undefined) throw new Error(`Invalid week: ${week}`);
	const jan4 = new Date(Date.UTC(Number(year), 0, 4));
	const monday = addDays(toIsoDate(jan4), -isoWeekday(jan4));
	return addDays(monday, (Number(number) - 1) * 7);
}

export function weekDates(week: string): string[] {
	const start = weekStart(week);
	return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function weekTitle(week: string): string {
	return `Week ${String(Number(week.slice(6)))}, ${week.slice(0, 4)}`;
}

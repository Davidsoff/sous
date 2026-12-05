import { isoWeek, weekStart } from './menu';

// Null when JavaScript would roll the values into another date, like 2026-02-31.
export function calendarDate(year: number, month: number, day: number): Date | null {
	const date = new Date(Date.UTC(year, month - 1, day));
	return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 ? date : null;
}

export function isCalendarDate(text: string): boolean {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
	return match !== null && calendarDate(Number(match[1]), Number(match[2]), Number(match[3])) !== null;
}

export function isIsoWeek(week: string): boolean {
	return /^\d{4}-W\d{2}$/.test(week) && isoWeek(weekStart(week)) === week;
}

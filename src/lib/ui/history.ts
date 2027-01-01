const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
	['year', 365 * 24 * 3600],
	['month', 30 * 24 * 3600],
	['week', 7 * 24 * 3600],
	['day', 24 * 3600],
	['hour', 3600],
	['minute', 60]
];

export function relativeTime(date: string, now: Date = new Date(), locale = 'en'): string {
	const then = new Date(date);
	const seconds = (then.getTime() - now.getTime()) / 1000;
	const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
	for (const [unit, size] of UNITS) {
		if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
	}
	return 'just now';
}

export function absoluteTime(date: string, locale?: string, timeZone?: string): string {
	const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone });
	return format.format(new Date(date));
}

export function clockTime(date: string, locale?: string, timeZone?: string): string {
	const format = new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone });
	return format.format(new Date(date));
}

export function shortHash(hash: string): string {
	return hash.slice(0, 7);
}

export function restoreMessage(path: string, hash: string): string {
	return `Restore ${path} to ${shortHash(hash)}`;
}

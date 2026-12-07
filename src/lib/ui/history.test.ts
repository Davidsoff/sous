import { describe, expect, it } from 'vitest';
import { absoluteTime, relativeTime, restoreMessage, shortHash } from './history';

const now = new Date('2026-12-05T12:00:00Z');
function ago(seconds: number): string {
	const then = new Date(now.getTime() - seconds * 1000);
	return then.toISOString();
}

describe('relativeTime', () => {
	it('picks the largest unit that fits', () => {
		expect(relativeTime(ago(0), now)).toBe('just now');
		expect(relativeTime(ago(59), now)).toBe('just now');
		expect(relativeTime(ago(60), now)).toBe('1 minute ago');
		expect(relativeTime(ago(170), now)).toBe('3 minutes ago');
		expect(relativeTime(ago(3600), now)).toBe('1 hour ago');
		expect(relativeTime(ago(5 * 3600), now)).toBe('5 hours ago');
		expect(relativeTime(ago(24 * 3600), now)).toBe('yesterday');
		expect(relativeTime(ago(3 * 24 * 3600), now)).toBe('3 days ago');
		expect(relativeTime(ago(7 * 24 * 3600), now)).toBe('last week');
		expect(relativeTime(ago(14 * 24 * 3600), now)).toBe('2 weeks ago');
		expect(relativeTime(ago(30 * 24 * 3600), now)).toBe('last month');
		expect(relativeTime(ago(90 * 24 * 3600), now)).toBe('3 months ago');
		expect(relativeTime(ago(365 * 24 * 3600), now)).toBe('last year');
		expect(relativeTime(ago(800 * 24 * 3600), now)).toBe('2 years ago');
	});

	it('handles dates in the future and other locales', () => {
		expect(relativeTime(ago(-2 * 3600), now)).toBe('in 2 hours');
		expect(relativeTime(ago(-30), now)).toBe('just now');
		expect(relativeTime(ago(2 * 24 * 3600), now, 'nl')).toBe('eergisteren');
	});

	it('defaults to the current time', () => {
		const current = new Date();
		expect(relativeTime(current.toISOString())).toBe('just now');
	});
});

describe('absoluteTime', () => {
	it('shows the date and time', () => {
		expect(absoluteTime('2026-12-01T09:30:00Z', 'en-GB', 'UTC')).toBe('1 Dec 2026, 09:30');
		expect(absoluteTime('2026-12-01T09:30:00Z', 'en-US', 'America/New_York')).toBe('Dec 1, 2026, 4:30 AM');
	});
});

describe('shortHash and restoreMessage', () => {
	it('use the first seven characters of the hash', () => {
		expect(shortHash('0123456789abcdef')).toBe('0123456');
		expect(restoreMessage('Mains/Soup', '0123456789abcdef')).toBe('Restore Mains/Soup to 0123456');
	});
});

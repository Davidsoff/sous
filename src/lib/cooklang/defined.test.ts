import { expect, test } from 'vitest';
import { defined, groupsOf } from './defined';

test('defined returns a value that exists, also a falsy one, and throws for a missing value', () => {
	expect(defined('a')).toBe('a');
	expect(defined(0)).toBe(0);
	expect(defined(null)).toBeNull();
	expect(() => {
		defined(undefined);
	}).toThrow('A value that must exist is missing.');
});

test('groupsOf gives the named groups of a match, and no groups for a failed match or a match without names', () => {
	expect(groupsOf(/(?<year>\d{4})-W(?<week>\d{2})/v.exec('2026-W51'))).toEqual({ year: '2026', week: '51' });
	expect(groupsOf(/\d+/v.exec('12'))).toEqual({});
	const none = groupsOf(null);
	expect(none).toEqual({});
	expect(Object.isFrozen(none)).toBe(true);
});

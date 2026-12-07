import { describe, expect, test } from 'vitest';
import { defined, NO_GROUPS } from './defined';

describe('defined', () => {
	test('returns a value that exists, also a falsy one', () => {
		expect(defined('a')).toBe('a');
		expect(defined(0)).toBe(0);
		expect(defined(null)).toBeNull();
	});

	test('throws for a missing value', () => {
		expect(() => {
			defined(undefined);
		}).toThrow('A value that must exist is missing.');
	});
});

test('NO_GROUPS has no groups and cannot change', () => {
	expect(NO_GROUPS).toEqual({});
	expect(Object.isFrozen(NO_GROUPS)).toBe(true);
});

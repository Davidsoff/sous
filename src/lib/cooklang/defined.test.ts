import { expect, test } from 'vitest';
import { defined } from './defined';

test('defined returns a value that exists, also a falsy one, and throws for a missing value', () => {
	expect(defined('a')).toBe('a');
	expect(defined(0)).toBe(0);
	expect(defined(null)).toBeNull();
	expect(() => {
		defined(undefined);
	}).toThrow('A value that must exist is missing.');
});

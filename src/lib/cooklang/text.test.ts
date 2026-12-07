import { expect, test } from 'vitest';
import { trimEndWhile } from './text';

test('trimEndWhile removes the matching characters at the end only', () => {
	expect(trimEndWhile('a.b!?', /[!.?]/v)).toBe('a.b');
	expect(trimEndWhile('!?', /[!?]/v)).toBe('');
	expect(trimEndWhile('', /[!?]/v)).toBe('');
	expect(trimEndWhile('abc', /[!?]/v)).toBe('abc');
});

test('trimEndWhile takes linear time on a long run of matching characters', () => {
	const text = `a${'.'.repeat(50_000)}b`;
	const start = performance.now();
	expect(trimEndWhile(text, /\./v)).toBe(text);
	expect(trimEndWhile(`${text}${'.'.repeat(50_000)}`, /\./v)).toBe(text);
	expect(performance.now() - start).toBeLessThan(100);
});

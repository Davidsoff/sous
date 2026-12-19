import { expect, test } from 'vitest';
import { expectLinear, LONG } from '../../test/linear';
import { trimEndWhile } from './text';

test('trimEndWhile removes the matching characters at the end only, in linear time', () => {
	expect(trimEndWhile('a.b!?', /[!.?]/v)).toBe('a.b');
	expect(trimEndWhile('!?', /[!?]/v)).toBe('');
	expect(trimEndWhile('', /[!?]/v)).toBe('');
	expect(trimEndWhile('abc', /[!?]/v)).toBe('abc');
	const text = `a${'.'.repeat(LONG)}b`;
	expect(trimEndWhile(`${text}${'.'.repeat(LONG)}`, /\./v)).toBe(text);
	expectLinear((n) => trimEndWhile(`a${'.'.repeat(n)}`, /\./v));
});

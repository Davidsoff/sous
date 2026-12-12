import { expect, test } from 'vitest';

test('a v-flag character class accepts the escape \\&', () => {
	expect('a&b&c'.replaceAll(/[\&a]/gv, '_')).toBe('__b_c');
});

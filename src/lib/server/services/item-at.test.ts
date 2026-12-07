import { expect, it } from 'vitest';
import { itemAt } from './item-at';

it('gives the item at an index, and nothing outside the list', () => {
	expect(itemAt(['a', 'b'], 1)).toBe('b');
	expect(itemAt(['a', 'b'], 2)).toBeUndefined();
	expect(itemAt(['a', 'b'], -1)).toBeUndefined();
});

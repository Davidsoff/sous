import { expect, it } from 'vitest';
import { basketUrl, fillProblem } from './basket';

it('gives the address of a review, and the reason why a fill cannot start', () => {
	expect(basketUrl('albert-heijn')).toBe('/shopping/basket/albert-heijn');
	expect(fillProblem(true)).toBeNull();
	expect(fillProblem(false)).toBe('You’re offline. Reconnect to fill a basket.');
});

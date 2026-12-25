import { expect, it } from 'vitest';
import { reviewItem } from '../../test/fixtures/shopping-item';
import { basketUrl, fillProblem, reviewedItems, reviewProblem, productDetails } from './basket';

const product = { id: '1', name: 'Melk', packSize: null };
const milk = reviewItem('Milk', { quantities: [{ value: { kind: 'number', value: 2 }, unit: 'l', scalable: true }], product });
const salt = reviewItem('Salt');

it('gives the address of a review, and the reason why a fill cannot start', () => {
	expect(basketUrl('albert-heijn')).toBe('/shopping/basket/albert-heijn');
	expect(fillProblem(true)).toBeNull();
	expect(fillProblem(false)).toBe('You’re offline. Reconnect to fill a basket.');
});

it('gives the pack size and the price of a product, if known', () => {
	expect(productDetails(product)).toBe('');
	expect(productDetails({ ...product, packSize: '1 l' })).toBe('1 l');
	expect(productDetails({ ...product, packSize: '1 l', price: 1.3 })).toBe('1 l · €1.30');
	expect(productDetails({ ...product, price: 0 })).toBe('€0.00');
});

it('gives the reason why a review cannot fill the basket yet', () => {
	expect(reviewProblem(false, [milk])).toBe('You’re offline. Reconnect to fill a basket.');
	expect(reviewProblem(true, [])).toBe('Select at least one item.');
	expect(reviewProblem(true, [milk, salt])).toBe('Choose a product for 1 item, or deselect it.');
	expect(reviewProblem(true, [salt, salt])).toBe('Choose a product for 2 items, or deselect them.');
	expect(reviewProblem(true, [milk])).toBeNull();
});

it('sends each item as the user saw it, and a deselected item without its product', () => {
	const butter = reviewItem('Butter', { optionalQuantities: milk.quantities, product });
	expect(reviewedItems([salt, milk, butter], new Set(['butter']), new Map([['milk', 3]]))).toEqual([
		{ key: 'salt', quantities: [], optionalQuantities: [], productId: null, packCount: 1 },
		{ key: 'milk', quantities: ['2%l'], optionalQuantities: [], productId: '1', packCount: 3 },
		{ key: 'butter', quantities: [], optionalQuantities: ['2%l'], productId: null, packCount: 1 }
	]);
});

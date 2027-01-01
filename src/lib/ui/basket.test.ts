import { expect, it } from 'vitest';
import { parseQuantity } from '../cooklang/quantity';
import type { Quantity } from '../cooklang/types';
import { reviewItem } from '../../test/fixtures/shopping-item';
import { clockTime } from './history';
import {
	basketUrl,
	damagedFillNotice,
	directFillProblems,
	fillProblem,
	proposalProblems,
	packsByItem,
	reviewedItems,
	reviewProblem,
	productDetails
} from './basket';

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

it('gives the reasons why Sous cannot propose products, and names a pasted address only if the supermarket has one', () => {
	const review = {
		supermarket: { id: 'picnic' as const, name: 'Picnic' },
		proposalProblem: null,
		blockedUntil: null,
		takesAddress: false
	};
	expect(proposalProblems({ ...review, takesAddress: true })).toEqual([]);
	expect(proposalProblems({ ...review, proposalProblem: 'No file', takesAddress: true })).toEqual([
		'No file',
		'You can paste the address of each product instead.'
	]);
	const blockedUntil = '2026-12-25T15:00:00.000Z';
	expect(proposalProblems({ ...review, proposalProblem: 'Not connected', blockedUntil })).toEqual([
		'Not connected',
		`Picnic blocks Sous at the moment. Sous sends nothing to Picnic until ${clockTime(blockedUntil)}.`
	]);
});

it('gives the reason why a review cannot fill the basket yet', () => {
	expect(reviewProblem(false, [milk])).toBe('You’re offline. Reconnect to fill a basket.');
	expect(reviewProblem(true, [])).toBe('Select at least one item.');
	expect(reviewProblem(true, [milk, salt])).toBe('Choose a product for 1 item, or deselect it.');
	expect(reviewProblem(true, [salt, salt])).toBe('Choose a product for 2 items, or deselect them.');
	expect(reviewProblem(true, [milk])).toBeNull();
});

it('names each product that is not in the basket with its items and the reason, and counts the others', () => {
	const review = [milk, reviewItem('Butter', { product: { ...product, id: '2', name: 'Rijst' } }), { ...salt, product }];
	const problems = [
		{ productId: '1', reason: 'Refused.' },
		{ productId: '2', reason: 'Blocked.' }
	];
	expect(directFillProblems({ addedCount: 1, problems, notSentCount: 2 }, review)).toEqual([
		'Melk (for Milk, Salt): Refused.',
		'Rijst (for Butter): Blocked.',
		'Sous stopped, and did not send 2 products.',
		'Sous put 1 product in the basket.'
	]);
	expect(directFillProblems({ addedCount: 0, problems: problems.slice(1), notSentCount: 0 }, [])).toEqual([
		'2: Blocked.',
		'Sous put 0 products in the basket.'
	]);
});

const amounts = (...texts: string[]) => texts.map((text) => parseQuantity(text)).filter((each): each is Quantity => each !== null);
const flour = (name: string, packSize: string | null, ...texts: string[]) =>
	reviewItem(name, { quantities: amounts(...texts), product: { id: 'bloem', name: 'AH bloem', packSize } });

it.each<[needed: string[], packSize: string | null, packCount: number | 'check']>([
	[['700%g'], '500 g', 2],
	[['0.5%kg'], '500 g', 1],
	[['500%g', '0.6%kg'], '500 g', 3],
	[['200%g'], 'ca. 150 g', 2],
	[['200%g'], 'Ca 150 g', 2],
	[['700%ml'], '3 x 200 ml', 2],
	[['3%l'], '6x0,33 L', 2],
	[['990%ml'], '3 X 0,33 l', 1],
	[['1.1%kg'], '100 g', 11],
	[['7'], '6 stuks', 2],
	[['3%stuks'], 'per stuk', 3],
	[['3%Stuk'], '2 x 1 ST', 2],
	[['2-3%kg'], '1 kg', 3],
	[['1%kg'], '1 g', 99],
	[['0%g'], '500 g', 1],
	// Sous cannot compare these.
	[['3'], '500 g', 'check'],
	[['700%g', '3'], '500 g', 'check'],
	[['2%clove'], 'per stuk', 'check'],
	[['2%el'], '500 g', 'check'],
	[['a bit%g'], '500 g', 'check'],
	[[], '500 g', 'check'],
	[['700%g'], null, 'check'],
	[['700%g'], '0 g', 'check'],
	[['4%min'], '4 min', 'check'],
	[['700%g'], 'los per 500 g', 'check'],
	[['700%g'], '500 g extra', 'check'],
	[['3'], 'per stuk of meer', 'check']
])('calculates the pack count for %j with a pack of %s', (needed, packSize, packCount) => {
	expect(packsByItem([flour('Flour', packSize, ...needed)], new Map()).get('flour')).toMatchObject(
		packCount === 'check' ? { count: 1, needsCheck: true } : { count: packCount, needsCheck: false }
	);
});

it('gives the selected items with the same product one pack count, also when the user changes it', () => {
	const items = [
		// This match has no pack size, but the match of the next item has the size of the same product.
		flour('Flour', null, '200%g'),
		{ ...flour('Patent flour', '500 g'), optionalQuantities: amounts('200%g') },
		milk,
		salt
	];
	const both = packsByItem(items, new Map());
	expect(both.get('flour')).toMatchObject({ count: 1, needsCheck: false, items: ['Flour', 'Patent flour'] });
	expect(both.get('patent flour')).toEqual(both.get('flour'));
	expect(both.get('milk')).toMatchObject({ productId: '1', count: 1, needsCheck: true, items: ['Milk'] });
	expect(both.has('salt')).toBe(false);

	// The user changed the count for these two items and these amounts only.
	const changed = new Map([
		[both.get('flour')?.id ?? '', 4],
		[both.get('milk')?.id ?? '', 2]
	]);
	expect(packsByItem(items, changed).get('patent flour')).toMatchObject({ count: 4 });
	expect(packsByItem(items, changed).get('milk')).toMatchObject({ count: 2, needsCheck: false });
	const one = packsByItem(items.slice(1), changed);
	expect(one.get('patent flour')).toMatchObject({ count: 1, items: ['Patent flour'] });
	expect(one.has('flour')).toBe(false);
	expect(packsByItem([...items, flour('Rye flour', '500 g')], changed).get('flour')).toMatchObject({ count: 1, needsCheck: true });
	const more = [flour('Flour', '500 g', '900%g'), ...items.slice(1)];
	expect(packsByItem(more, changed).get('flour')).toMatchObject({ count: 3 });
});

it('sends each item as the user saw it, and a deselected item without its product', () => {
	const butter = reviewItem('Butter', { optionalQuantities: milk.quantities, product });
	const items = [salt, milk, butter];
	const selected = [salt, milk];
	const milkPacks = packsByItem(selected, new Map()).get('milk');
	const packs = packsByItem(selected, new Map([[milkPacks?.id ?? '', 3]]));
	expect(reviewedItems(items, packs)).toEqual([
		{ key: 'salt', quantities: [], optionalQuantities: [], productId: null, packCount: 1 },
		{ key: 'milk', quantities: ['2%l'], optionalQuantities: [], productId: '1', packCount: 3 },
		{ key: 'butter', quantities: [], optionalQuantities: ['2%l'], productId: null, packCount: 1 }
	]);
});

it('asks the user to check the basket if the stored fill is damaged', () => {
	expect(damagedFillNotice('Picnic')).toEqual({
		title: 'Sous lost the last fill at Picnic',
		messages: [
			'This browser has a fill that Sous cannot read. The products can be in your basket. Check the basket at Picnic before you fill it again.'
		]
	});
});

import { expect, test } from 'vitest';
import type { PantryItem } from './pantry';
import { splitPantry, subtractPantry, type ShoppingAmounts } from './pantry-subtraction';
import { parseQuantity } from './quantity';
import type { Quantity } from './types';

const TODAY = new Date('2026-12-12T00:00:00Z');
const SHOW = { pantrySubtraction: 'show', today: TODAY } as const;
const SUBTRACT = { pantrySubtraction: 'subtract', today: TODAY } as const;

function q(text: string): Quantity {
	return parseQuantity(text)!;
}

function amounts(required: string[], optional: string[] = [], loose: string[] = []): ShoppingAmounts {
	return {
		required: [
			...required.map((text) => ({ quantity: parseQuantity(text), isLoose: false })),
			...loose.map((text) => ({ quantity: parseQuantity(text), isLoose: true }))
		],
		optional: optional.map((text) => parseQuantity(text))
	};
}

function pantryItem(quantity: string | null, extra: Partial<PantryItem> = {}): PantryItem {
	return { name: 'rice', section: 'pantry', quantity: parseQuantity(quantity), low: null, expire: null, bought: null, ...extra };
}

test('subtractPantry gives the amounts to buy, whether the item is at home, and the pantry note', () => {
	const at = (quantities: string[], optionalQuantities: string[], isAtHome: boolean, note: string | null) => {
		return {
			quantities: quantities.map((text) => q(text)),
			optionalQuantities: optionalQuantities.map((text) => q(text)),
			isAtHome,
			note
		};
	};
	const cases: [string, ShoppingAmounts, PantryItem | null, typeof SHOW | typeof SUBTRACT, ReturnType<typeof at>][] = [
		['no pantry item: sums the amounts', amounts(['200%g', '300%g'], ['1%cup']), null, SUBTRACT, at(['500%g'], ['1%cup'], false, null)],
		['Show mode: only a note', amounts(['500%g']), pantryItem('1%kg'), SHOW, at(['500%g'], [], false, '1 kg')],
		['Show mode, no pantry quantity', amounts(['500%g']), pantryItem(null), SHOW, at(['500%g'], [], false, 'in stock')],
		['Show mode, expired item', amounts(['500%g']), pantryItem('1%kg', { expire: '2026-12-01' }), SHOW, at(['500%g'], [], false, '1 kg')],
		[
			'takes the pantry amount off the required amount',
			amounts(['500%g']),
			pantryItem('200%g'),
			SUBTRACT,
			at(['300%g'], [], false, '200 g')
		],
		[
			'the rest goes to the optional amount',
			amounts(['500%g'], ['100%g']),
			pantryItem('0.55%kg'),
			SUBTRACT,
			at([], ['50%g'], false, '0.55 kg')
		],
		[
			'covers the required and the optional amount',
			amounts(['500%g'], ['100%g']),
			pantryItem('600%g'),
			SUBTRACT,
			at([], [], true, '600 g')
		],
		[
			'no pantry quantity: at home, drops the optional amount',
			amounts(['500%g'], ['1%cup']),
			pantryItem(null),
			SUBTRACT,
			at([], [], true, 'in stock')
		],
		[
			'a required amount without a quantity',
			{ required: [{ quantity: null, isLoose: false }], optional: [] },
			pantryItem('500%g'),
			SUBTRACT,
			at([], [], true, '500 g')
		],
		['never reduces a loose amount', amounts(['500%g'], [], ['1%kg']), pantryItem('2%kg'), SUBTRACT, at(['1%kg'], [], false, '2 kg')],
		[
			'a loose amount, no pantry quantity',
			amounts([], ['1%cup'], ['1%kg']),
			pantryItem(null),
			SUBTRACT,
			at(['1%kg'], [], false, 'in stock')
		],
		[
			'keeps the amounts in another unit and the text amounts',
			amounts(['3', 'a few', 'some%g', '200%g']),
			pantryItem('500%g'),
			SUBTRACT,
			at(['3', 'a few', 'some%g'], [], false, '500 g')
		],
		['an unknown unit', amounts(['5%cloves']), pantryItem('2%cloves'), SUBTRACT, at(['3%cloves'], [], false, '2 cloves')],
		['a pantry amount that is not a number', amounts(['500%g']), pantryItem('some%g'), SUBTRACT, at(['500%g'], [], false, 'some g')],
		['a float rest after a unit conversion is zero', amounts(['4.03%kg']), pantryItem('4030%g'), SUBTRACT, at([], [], true, '4030 g')],
		['expires today', amounts(['500%g']), pantryItem('1%kg', { expire: '2026-12-12' }), SUBTRACT, at([], [], true, '1 kg')],
		[
			'expired',
			amounts(['500%g'], ['50%g']),
			pantryItem('1%kg', { expire: '2026-12-11' }),
			SUBTRACT,
			at(['500%g'], ['50%g'], false, 'expired')
		],
		[
			'running low',
			amounts(['500%g'], ['50%g']),
			pantryItem('200%g', { low: q('250%g') }),
			SUBTRACT,
			at(['500%g'], ['50%g'], false, '200 g')
		]
	];
	for (const [label, required, item, when, expected] of cases)
		expect(subtractPantry(required, item ? [item] : [], when), label).toEqual(expected);
	expect(subtractPantry(amounts(['200-600%g']), [pantryItem('300-400%g')], SUBTRACT).quantities).toEqual([
		{ value: { kind: 'range', start: 0, end: 300 }, unit: 'g', scalable: true }
	]);
});

test('subtractPantry adds the pantry items of all storage places, each with its own expiry date and low mark', () => {
	const expired = { expire: '2026-12-11' };
	const cases: [string, string[], PantryItem[], string[], string | null][] = [
		['the same unit', ['500%g'], [pantryItem('100%g'), pantryItem('900%g')], [], '1 kg'],
		['units that convert, and not enough', ['3%kg'], [pantryItem('500%g'), pantryItem('1%kg')], ['1.5%kg'], '1.5 kg'],
		['different units', ['500%g', '3'], [pantryItem('200%g'), pantryItem('2')], ['300%g', '1'], '200 g + 2'],
		['one item without a quantity', ['500%g'], [pantryItem('100%g'), pantryItem(null)], [], 'in stock'],
		['one expired item', ['500%g'], [pantryItem('100%g'), pantryItem('900%g', expired)], ['400%g'], '100 g'],
		['only expired items', ['500%g'], [pantryItem('1%kg', expired), pantryItem(null, expired)], ['500%g'], 'expired'],
		['one item that runs low', ['500%g'], [pantryItem('100%g', { low: q('100%g') }), pantryItem('300%g')], ['200%g'], '400 g']
	];
	for (const [label, required, items, left, note] of cases) {
		expect(subtractPantry(amounts(required), items, SUBTRACT), label).toEqual({
			quantities: left.map((text) => q(text)),
			optionalQuantities: [],
			isAtHome: left.length === 0,
			note
		});
	}
});

function use(quantity: string | null) {
	return { required: [{ quantity: quantity === null ? null : q(quantity), isLoose: false }], optional: [], date: null };
}

test('splitPantry has an ingredient without an amount at home until the uses before it took all pantry items', () => {
	const cases: [string[], boolean][] = [
		[['500%g'], false],
		[['500%g', '2'], true],
		[['500%g', 'some'], true]
	];
	for (const [quantities, isAtHome] of cases) {
		const items = quantities.map((quantity) => pantryItem(quantity));
		expect(
			splitPantry([use('500%g'), use(null)], items, SUBTRACT).map((each) => each.isAtHome),
			quantities.join(' + ')
		).toEqual([true, isAtHome]);
	}
});

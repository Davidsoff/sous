import { describe, expect, it } from 'vitest';
import type { PantryItem } from './pantry';
import { subtractPantry, type ShoppingAmounts } from './pantry-subtraction';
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

describe('subtractPantry', () => {
	it('sums the amounts and gives no note without a pantry item', () => {
		expect(subtractPantry(amounts(['200%g', '300%g'], ['1%cup']), null, SUBTRACT)).toEqual({
			quantities: [q('500%g')],
			optionalQuantities: [q('1%cup')],
			isAtHome: false,
			note: null
		});
	});

	it('only adds the pantry amount as a note in Show mode', () => {
		expect(subtractPantry(amounts(['500%g']), pantryItem('1%kg'), SHOW)).toEqual({
			quantities: [q('500%g')],
			optionalQuantities: [],
			isAtHome: false,
			note: '1 kg'
		});
		expect(subtractPantry(amounts(['500%g']), pantryItem(null), SHOW).note).toBe('in stock');
	});

	it('takes the pantry amount off the required amount', () => {
		expect(subtractPantry(amounts(['500%g']), pantryItem('200%g'), SUBTRACT)).toEqual({
			quantities: [q('300%g')],
			optionalQuantities: [],
			isAtHome: false,
			note: '200 g'
		});
	});

	it('uses what is left of the pantry amount for the optional amount', () => {
		const result = subtractPantry(amounts(['500%g'], ['100%g']), pantryItem('0.55%kg'), SUBTRACT);
		expect(result).toMatchObject({ quantities: [], optionalQuantities: [q('50%g')], isAtHome: false });
	});

	it('is at home when the pantry amount covers the required and the optional amount', () => {
		expect(subtractPantry(amounts(['500%g'], ['100%g']), pantryItem('600%g'), SUBTRACT)).toEqual({
			quantities: [],
			optionalQuantities: [],
			isAtHome: true,
			note: '600 g'
		});
	});

	it('is at home when the pantry item has no quantity, and drops the optional amount', () => {
		expect(subtractPantry(amounts(['500%g'], ['1%cup']), pantryItem(null), SUBTRACT)).toEqual({
			quantities: [],
			optionalQuantities: [],
			isAtHome: true,
			note: 'in stock'
		});
	});

	it('is at home when a required amount without a quantity meets a pantry quantity', () => {
		const result = subtractPantry({ required: [{ quantity: null, isLoose: false }], optional: [] }, pantryItem('500%g'), SUBTRACT);
		expect(result).toEqual({ quantities: [], optionalQuantities: [], isAtHome: true, note: '500 g' });
	});

	it('never reduces a loose amount and keeps its shopping item on the list', () => {
		expect(subtractPantry(amounts(['500%g'], [], ['1%kg']), pantryItem('2%kg'), SUBTRACT)).toEqual({
			quantities: [q('1%kg')],
			optionalQuantities: [],
			isAtHome: false,
			note: '2 kg'
		});
		expect(subtractPantry(amounts([], ['1%cup'], ['1%kg']), pantryItem(null), SUBTRACT)).toEqual({
			quantities: [q('1%kg')],
			optionalQuantities: [],
			isAtHome: false,
			note: 'in stock'
		});
	});

	it('keeps the amounts in another unit and the text amounts', () => {
		const result = subtractPantry(amounts(['3', 'a few', '200%g']), pantryItem('500%g'), SUBTRACT);
		expect(result).toMatchObject({ quantities: [q('3'), q('a few')], isAtHome: false });
	});

	it('reduces nothing with a pantry amount that is not a number', () => {
		expect(subtractPantry(amounts(['500%g']), pantryItem('some%g'), SUBTRACT).quantities).toEqual([q('500%g')]);
	});

	it('reduces each end of a range by the start of a pantry range', () => {
		expect(subtractPantry(amounts(['200-600%g']), pantryItem('300-400%g'), SUBTRACT).quantities).toEqual([
			{ value: { kind: 'range', start: 0, end: 300 }, unit: 'g', scalable: true }
		]);
	});

	it('treats a float rest after a unit conversion as zero', () => {
		expect(subtractPantry(amounts(['4.03%kg']), pantryItem('4030%g'), SUBTRACT)).toMatchObject({ quantities: [], isAtHome: true });
	});

	it.each([
		['expired', pantryItem('1%kg', { expire: '2026-12-11' }), 'expired'],
		['running low', pantryItem('200%g', { low: q('250%g') }), '200 g']
	])('covers nothing with a pantry item that is %s', (_, item, note) => {
		expect(subtractPantry(amounts(['500%g'], ['50%g']), item, SUBTRACT)).toEqual({
			quantities: [q('500%g')],
			optionalQuantities: [q('50%g')],
			isAtHome: false,
			note
		});
	});

	it('subtracts a pantry item that expires today', () => {
		expect(subtractPantry(amounts(['500%g']), pantryItem('1%kg', { expire: '2026-12-12' }), SUBTRACT)).toMatchObject({
			isAtHome: true,
			note: '1 kg'
		});
	});

	it('keeps the pantry note of an expired pantry item in Show mode', () => {
		expect(subtractPantry(amounts(['500%g']), pantryItem('1%kg', { expire: '2026-12-01' }), SHOW).note).toBe('1 kg');
	});
});

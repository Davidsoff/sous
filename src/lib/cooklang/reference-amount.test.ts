import { describe, expect, it } from 'vitest';
import { parseQuantity } from './quantity';
import { referenceAmount, type RecipeSize } from './reference-amount';

const amounts = (...texts: string[]) => texts.map((text) => parseQuantity(text)!);
const soup: RecipeSize = { servings: 4, yield: amounts('2%jars', '1%l') };
const stock: RecipeSize = { servings: null, yield: amounts('1%l') };
const plain: RecipeSize = { servings: 4, yield: [] };
const bare: RecipeSize = { servings: null, yield: [] };

describe('referenceAmount', () => {
	it.each<[string, string | null, RecipeSize, number | null, number | null, string, string | null]>([
		['no amount', null, plain, 1, 4, '4 servings', null],
		['no amount, no recipe servings', null, bare, 1, null, '', null],
		['a plain number', '2', plain, 2, 8, '8 servings', null],
		['a plain number with an empty unit', '2% ', { ...plain, servings: 0.5 }, 2, 1, '1 serving', null],
		['a plain number, no recipe servings', '2', bare, 2, null, '× 2', null],
		['a range', '2-3', bare, 2, null, '× 2–3', null],
		['servings', '6%Servings', plain, 1.5, 6, '6 servings', null],
		['servings, no recipe servings', '1%serving', bare, 1, 1, '1 serving', null],
		['a unit of the yield', '2%l', soup, 2, 8, '2 l', null],
		['a different unit of the same kind', '250%ml', soup, 0.25, 1, '250 ml', null],
		['a unit of the yield, no recipe servings', '2%l', stock, 2, null, '2 l', null],
		['a yield that is a range', '3%loaves', { servings: 4, yield: amounts('1-2%loaves') }, 3, 12, '3 loaves', null],
		['a number of servings that is not whole', '1%l', { servings: 1, yield: amounts('3%l') }, 1 / 3, 0.333, '1 l', null],
		['no yield in that unit', '2%kg', soup, null, null, '2 kg', 'No yield in kg'],
		['a yield of nothing', '2%kg', { servings: 4, yield: amounts('0%kg') }, null, null, '2 kg', 'No yield in kg'],
		['a yield without a number', '2%kg', { servings: 4, yield: amounts('some%kg') }, null, null, '2 kg', 'No yield in kg'],
		['a text', 'a lot', plain, null, null, 'a lot', null]
	])('reads %s', (_case, amount, recipe, factor, servings, text, problem) => {
		expect(referenceAmount(parseQuantity(amount), recipe)).toEqual({ factor, servings, text, problem });
	});
});

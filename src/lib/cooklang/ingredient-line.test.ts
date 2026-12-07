import { describe, expect, it } from 'vitest';
import { amountText, ingredientToken, normalizeFractions, parseAmountText, parseIngredientLine } from './ingredient-line';

const number_ = (value: number, unit: string | null = null) => ({ value: { kind: 'number', value }, unit, scalable: true });

describe('normalizeFractions', () => {
	it('spells out unicode fractions', () => {
		expect(normalizeFractions('1½ cups')).toBe('1 1/2 cups');
		expect(normalizeFractions('1 ½ cups')).toBe('1 1/2 cups');
		expect(normalizeFractions('¾ tsp')).toBe('3/4 tsp');
		expect(normalizeFractions('1⁄2 tsp')).toBe('1/2 tsp');
		expect(normalizeFractions('1 ⁄ 2 tsp')).toBe('1/2 tsp');
		expect(normalizeFractions('⅛⅜⅝⅞⅓⅔⅕⅖⅗⅘⅙⅚¼')).toBe('1/83/85/87/81/32/31/52/53/54/51/65/61/4');
	});
});

describe('parseIngredientLine', () => {
	it.each([
		['2 cups flour, sifted', { name: 'flour', quantity: number_(2, 'cups'), note: 'sifted', optional: false }],
		['1 ½ tsp salt', { name: 'salt', quantity: number_(1.5, 'tsp'), note: null, optional: false }],
		['200g butter', { name: 'butter', quantity: number_(200, 'g'), note: null, optional: false }],
		['3 eggs', { name: 'eggs', quantity: number_(3), note: null, optional: false }],
		['2 large onions, finely chopped', { name: 'large onions', quantity: number_(2), note: 'finely chopped', optional: false }],
		['2 cloves garlic', { name: 'garlic', quantity: number_(2, 'cloves'), note: null, optional: false }],
		['1 (400 g) can chopped tomatoes', { name: 'chopped tomatoes', quantity: number_(1, 'can'), note: '400 g', optional: false }],
		['a pinch of salt', { name: 'salt', quantity: number_(1, 'pinch'), note: null, optional: false }],
		['an apple', { name: 'an apple', quantity: null, note: null, optional: false }],
		['salt and pepper to taste', { name: 'salt and pepper', quantity: null, note: 'to taste', optional: false }],
		['zout naar smaak', { name: 'zout', quantity: null, note: 'naar smaak', optional: false }],
		['1 tbsp. olive oil', { name: 'olive oil', quantity: number_(1, 'tbsp'), note: null, optional: false }],
		['4 fl oz cream', { name: 'cream', quantity: number_(4, 'fl oz'), note: null, optional: false }],
		['1 1/2 lbs chicken thighs (boneless)', { name: 'chicken thighs', quantity: number_(1.5, 'lbs'), note: 'boneless', optional: false }],
		['2,5 dl melk', { name: 'melk', quantity: number_(2.5, 'dl'), note: null, optional: false }],
		['2 teentjes knoflook', { name: 'knoflook', quantity: number_(2, 'teentjes'), note: null, optional: false }],
		['1 inch ginger', { name: 'ginger', quantity: number_(1, 'inch'), note: null, optional: false }],
		['1 in ginger', { name: 'ginger', quantity: number_(1, 'inch'), note: null, optional: false }],
		['parsley (optional)', { name: 'parsley', quantity: null, note: null, optional: true }],
		['chives, optional', { name: 'chives', quantity: null, note: null, optional: true }],
		['- 1 cup {sugar} @#~', { name: 'sugar', quantity: number_(1, 'cup'), note: null, optional: false }],
		['• 2 eggs', { name: 'eggs', quantity: number_(2), note: null, optional: false }],
		['1. 2 eggs', { name: 'eggs', quantity: number_(2), note: null, optional: false }],
		['5 minutes of patience', { name: 'minutes of patience', quantity: number_(5), note: null, optional: false }],
		['()', { name: '()', quantity: null, note: null, optional: false }],
		['1 cup  of   flour', { name: 'flour', quantity: number_(1, 'cup'), note: null, optional: false }],
		['1 cup flour.;', { name: 'flour', quantity: number_(1, 'cup'), note: null, optional: false }],
		['4 fl oz. cream', { name: 'cream', quantity: number_(4, 'fl oz'), note: null, optional: false }],
		['  - 2 eggs', { name: 'eggs', quantity: number_(2), note: null, optional: false }],
		['10) 2 eggs', { name: 'eggs', quantity: number_(2), note: null, optional: false }],
		['parsley ( Optional )', { name: 'parsley', quantity: null, note: null, optional: true }],
		['parsley (optional please)', { name: 'parsley', quantity: null, note: 'optional please', optional: false }],
		['salt (optional) (fine)', { name: 'salt', quantity: null, note: 'fine', optional: true }],
		['2 cups flour, optional, sifted', { name: 'flour', quantity: number_(2, 'cups'), note: 'optional, sifted', optional: false }],
		['salt  to taste', { name: 'salt', quantity: null, note: 'to taste', optional: false }],
		['salt to taste please', { name: 'salt to taste please', quantity: null, note: null, optional: false }],
		['A  pinch of salt', { name: 'salt', quantity: number_(1, 'pinch'), note: null, optional: false }],
		['1 / 2 cup milk', { name: 'milk', quantity: number_(0.5, 'cup'), note: null, optional: false }],
		['250 g van de bloem', { name: 'de bloem', quantity: number_(250, 'g'), note: null, optional: false }],
		['2 hours rest', { name: 'hours rest', quantity: number_(2), note: null, optional: false }],
		['2 F peppers', { name: 'F peppers', quantity: number_(2), note: null, optional: false }],
		['2 fl.oz. milk', { name: 'milk', quantity: number_(2, 'fl.oz'), note: null, optional: false }],
		['salt (not optional)', { name: 'salt', quantity: null, note: 'not optional', optional: false }],
		['salt, not optional', { name: 'salt', quantity: null, note: 'not optional', optional: false }],
		['salt,', { name: 'salt', quantity: null, note: null, optional: false }],
		['(large) eggs', { name: 'eggs', quantity: null, note: 'large', optional: false }],
		['eggs(large)', { name: 'eggs', quantity: null, note: 'large', optional: false }],
		['saus van de dag', { name: 'saus van de dag', quantity: null, note: null, optional: false }],
		['  2 eggs', { name: 'eggs', quantity: number_(2), note: null, optional: false }],
		['•2 eggs', { name: 'eggs', quantity: number_(2), note: null, optional: false }],
		['salt, finely \t chopped', { name: 'salt', quantity: null, note: 'finely chopped', optional: false }]
	])('reads %j', (line, expected) => {
		expect(parseIngredientLine(line)).toEqual(expected);
	});

	it.each([
		['2 fl. oz. milk', 'fl. oz.', 'milk'],
		['2 fl. oz milk', 'fl. oz', 'milk'],
		['2 fl oz. milk', 'fl oz', 'milk'],
		['2 fl oz milk', 'fl oz', 'milk'],
		['2 fl.oz. milk', 'fl.oz', 'milk'],
		['2 fl.oz milk', 'fl.oz', 'milk'],
		['2 Tbsp. butter', 'Tbsp', 'butter'],
		['2 tsp. salt', 'tsp', 'salt'],
		['2 lb. beef', 'lb', 'beef'],
		['2 oz. cheese', 'oz', 'cheese'],
		['2 c. flour', 'c', 'flour'],
		['2 in. ginger', 'inch', 'ginger'],
		['2 fluid ounces. milk', 'fluid ounces', 'milk']
	])('reads the unit in %j with or without periods', (line, unit, name) => {
		expect(parseIngredientLine(line)).toEqual({ name, quantity: number_(2, unit), note: null, optional: false });
	});

	it('reads ranges', () => {
		expect(parseIngredientLine('2-3 tbsp honey').quantity).toEqual({
			value: { kind: 'range', start: 2, end: 3 },
			unit: 'tbsp',
			scalable: true
		});
		expect(parseIngredientLine('2 to 3 carrots').quantity).toEqual({
			value: { kind: 'range', start: 2, end: 3 },
			unit: null,
			scalable: true
		});
		expect(parseIngredientLine('1 /2 - 3/ 4 cup milk').quantity).toEqual({
			value: { kind: 'range', start: 0.5, end: 0.75 },
			unit: 'cup',
			scalable: true
		});
		expect(parseIngredientLine('1/2 – 3/4 cup milk').quantity).toEqual({
			value: { kind: 'range', start: 0.5, end: 0.75 },
			unit: 'cup',
			scalable: true
		});
	});

	it('reads an amount or an amount and a unit without a name', () => {
		expect(parseIngredientLine('2').quantity).toEqual(number_(2));
		expect(parseIngredientLine('2 cups').quantity).toEqual(number_(2, 'cups'));
	});

	it('joins several notes', () => {
		expect(parseIngredientLine('1 onion (red), diced').note).toBe('diced; red');
	});

	it('does not read numbers inside words', () => {
		expect(parseIngredientLine('7up').quantity).toBeNull();
		expect(parseIngredientLine('1/2/3 mix').quantity).toBeNull();
	});
});

describe('ingredientToken', () => {
	it('writes Cooklang ingredients', () => {
		expect(ingredientToken({ name: 'salt', quantity: null })).toBe('@salt');
		expect(ingredientToken({ name: 'olive oil', quantity: null })).toBe('@olive oil{}');
		expect(ingredientToken({ name: 'olive \t oil', quantity: null })).toBe('@olive oil{}');
		expect(ingredientToken({ name: 'flour', quantity: number_(2.5, 'cups') as never, note: 'sifted (fine)' })).toBe(
			'@flour{2.5%cups}(sifted fine)'
		);
		expect(ingredientToken({ name: 'eggs', quantity: number_(1 / 3) as never, optional: true })).toBe('@?eggs{0.333}');
		expect(ingredientToken({ name: 'honey', quantity: { value: { kind: 'range', start: 2, end: 3 }, unit: 'tbsp', scalable: true } })).toBe(
			'@honey{2-3%tbsp}'
		);
		expect(ingredientToken({ name: 'herbs', quantity: { value: { kind: 'text', value: 'some' }, unit: null, scalable: false } })).toBe(
			'@herbs{some}'
		);
		expect(ingredientToken({ name: '{}', quantity: null })).toBe('@ingredient');
		expect(ingredientToken({ name: 'crème-fraîche', quantity: null })).toBe('@crème-fraîche');
	});
});

describe('parseAmountText', () => {
	it('reads typed amounts', () => {
		expect(parseAmountText('')).toBeNull();
		expect(parseAmountText('  ')).toBeNull();
		expect(parseAmountText('500 g')).toEqual(number_(500, 'g'));
		expect(parseAmountText('500g')).toEqual(number_(500, 'g'));
		expect(parseAmountText('1½ cups')).toEqual(number_(1.5, 'cups'));
		expect(parseAmountText('3')).toEqual(number_(3));
		expect(parseAmountText('2-3 cans')).toEqual({ value: { kind: 'range', start: 2, end: 3 }, unit: 'cans', scalable: true });
		expect(parseAmountText('1 to 2 {%kg}')).toEqual({ value: { kind: 'range', start: 1, end: 2 }, unit: 'kg', scalable: true });
		expect(parseAmountText('a  little')).toEqual({ value: { kind: 'text', value: 'a little' }, unit: null, scalable: false });
	});
	it('reads fractions', () => {
		expect(parseAmountText('1/2 kg')).toEqual(number_(0.5, 'kg'));
		expect(parseAmountText('1/2kg')).toEqual(number_(0.5, 'kg'));
		expect(parseAmountText('1 / 4 tsp')).toEqual(number_(0.25, 'tsp'));
		expect(parseAmountText('½ kg')).toEqual(number_(0.5, 'kg'));
		expect(parseAmountText('1 1/2 cups')).toEqual(number_(1.5, 'cups'));
		expect(parseAmountText('1,5 l')).toEqual(number_(1.5, 'l'));
		expect(parseAmountText('1 /2-3/ 4 kg')).toEqual({ value: { kind: 'range', start: 0.5, end: 0.75 }, unit: 'kg', scalable: true });
		expect(parseAmountText('1/2-3/4 cup')).toEqual({ value: { kind: 'range', start: 0.5, end: 0.75 }, unit: 'cup', scalable: true });
		expect(amountText(parseAmountText('1/2 kg'))).toBe('0.5 kg');
	});
	it('keeps amounts it can’t compute as text', () => {
		expect(parseAmountText('1/0 kg')).toEqual({ value: { kind: 'text', value: '1/0 kg' }, unit: null, scalable: false });
		expect(parseAmountText('1-2/0 kg')).toEqual({ value: { kind: 'text', value: '1-2/0 kg' }, unit: null, scalable: false });
	});
	it('writes amounts back', () => {
		expect(amountText(null)).toBe('');
		expect(amountText(number_(500, 'g') as never)).toBe('500 g');
		expect(amountText(number_(1 / 3) as never)).toBe('0.333');
		expect(amountText(parseAmountText('2-3 cans'))).toBe('2-3 cans');
		expect(amountText(parseAmountText('a little'))).toBe('a little');
	});
});

const LONG = 50_000;

const isFast = (run: () => unknown): boolean => {
	const start = performance.now();
	run();
	return performance.now() - start < 100;
};

describe('amounts that do not parse', () => {
	it('reads a zero denominator as no amount', () => {
		expect(parseIngredientLine('1/0 cup flour')).toEqual({ name: '1/0 cup flour', quantity: null, note: null, optional: false });
		expect(parseIngredientLine('2.1½ cup flour').quantity).toBeNull();
	});
});

describe('linear time on long lines', () => {
	it('reads ingredient lines', () => {
		expect(isFast(() => parseIngredientLine(`flour${'('.repeat(LONG)}`))).toBe(true);
		expect(isFast(() => parseIngredientLine(`flour${' ('.repeat(LONG / 2)}`))).toBe(true);
		expect(isFast(() => parseIngredientLine(`salt${' a'.repeat(LONG / 2)}`))).toBe(true);
		expect(isFast(() => ingredientToken({ name: `a${'.'.repeat(LONG)}b`, quantity: null }))).toBe(true);
		expect(isFast(() => parseAmountText(`1 ${'1 '.repeat(LONG / 2)}x`))).toBe(true);
		expect(isFast(() => normalizeFractions(`1${' '.repeat(LONG)}x`))).toBe(true);
	});
});

describe('edge cases of the linear parsing', () => {
	it('reads a closing parenthesis without an opening one as text', () => {
		expect(parseIngredientLine('flour) x')).toEqual({ name: 'flour) x', quantity: null, note: null, optional: false });
		expect(parseIngredientLine('salt )(fine)')).toEqual({ name: 'salt )', quantity: null, note: 'fine', optional: false });
	});
	it('reads an article only at the start', () => {
		expect(parseIngredientLine('xa cup').quantity).toBeNull();
	});
	it('needs white space before to taste', () => {
		expect(parseIngredientLine('pepperTo taste')).toEqual({ name: 'pepperTo taste', quantity: null, note: null, optional: false });
	});
});

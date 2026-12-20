import { describe, expect, it } from 'vitest';
import { expectLinear } from '../../test/linear';
import {
	addQuantities,
	convertQuantity,
	firstNumber,
	formatClock,
	formatDecimal,
	formatDuration,
	formatFraction,
	formatQuantity,
	formatValue,
	mapValue,
	parseAmount,
	parseQuantity,
	parseValue,
	quantityText,
	quantityToCooklang,
	roundDecimal,
	scaleQuantity,
	valueToCooklang
} from './quantity';
import type { Quantity } from './types';

const q = (value: number, unit: string | null = null, isScalable = true): Quantity => {
	return {
		value: { kind: 'number', value },
		unit,
		scalable: isScalable
	};
};
const r = (start: number, end: number, unit: string | null = null): Quantity => {
	return {
		value: { kind: 'range', start, end },
		unit,
		scalable: true
	};
};

it('roundDecimal keeps three significant digits, and formatDecimal drops trailing zeros', () => {
	for (const [input, expected] of [
		[1234.56, 1235],
		[100.4, 100],
		[99.96, 100],
		[12.34, 12.3],
		[10, 10],
		[1.234, 1.23],
		[0.005, 0.01],
		[-12.34, -12.3]
	] as const) {
		expect(roundDecimal(input), String(input)).toBe(expected);
	}
	expect(formatDecimal(2.5)).toBe('2.5');
	expect(formatDecimal(3)).toBe('3');
});

it('formatFraction writes common fractions as fraction characters, and formatValue picks the formatter', () => {
	for (const [input, expected] of [
		[0.5, '½'],
		[1.5, '1½'],
		[0.25, '¼'],
		[0.75, '¾'],
		[1 / 3, '⅓'],
		[2 / 3, '⅔'],
		[0.125, '⅛'],
		[0.375, '⅜'],
		[0.625, '⅝'],
		[0.875, '⅞'],
		[2, '2'],
		[2.01, '2'],
		[2.99, '3'],
		[0.45, '0.45'],
		[-1.5, '-1½'],
		[0, '0'],
		[0.02, '0.02']
	] as const) {
		expect(formatFraction(input), String(input)).toBe(expected);
	}
	expect(formatValue({ kind: 'number', value: 0.5 }, true)).toBe('½');
	expect(formatValue({ kind: 'number', value: 0.5 }, false)).toBe('0.5');
});

it('parseAmount reads numbers, decimal commas and fractions, in linear time', () => {
	for (const [input, expected] of [
		['2', 2],
		['1.5', 1.5],
		['1,5', 1.5],
		['1/2', 0.5],
		['1 / 4', 0.25],
		['1 1/2', 1.5],
		['2 3/4', 2.75],
		['1/0', null],
		['1 1/0', null],
		['abc', null],
		['', null],
		['1.2.3', null],
		[' 1/2 ', 0.5],
		['12 1/2', 12.5],
		['1  1 / 2', 1.5],
		['1 3/10', 1.3],
		['1 10/16', 1.625],
		['10/4', 2.5],
		['1/10', 0.1]
	] as const) {
		expect(parseAmount(input), input).toBe(expected);
	}
	expectLinear((n) => parseAmount(`${'1'.repeat(n)} x`));
});

describe('parseValue', () => {
	it('reads numbers and ranges with any dash', () => {
		expect(parseValue('4')).toEqual({ kind: 'number', value: 4 });
		expect(parseValue('2-3')).toEqual({ kind: 'range', start: 2, end: 3 });
		expect(parseValue('1/2 – 1')).toEqual({ kind: 'range', start: 0.5, end: 1 });
		expect(parseValue('2—3')).toEqual({ kind: 'range', start: 2, end: 3 });
	});
	it('falls back to text', () => {
		expect(parseValue(' a pinch ')).toEqual({ kind: 'text', value: 'a pinch' });
		expect(parseValue('1/0-2')).toEqual({ kind: 'text', value: '1/0-2' });
		expect(parseValue('2-1/0')).toEqual({ kind: 'text', value: '2-1/0' });
		expect(parseValue('2-few')).toEqual({ kind: 'text', value: '2-few' });
	});
});

describe('parseQuantity / quantityToCooklang', () => {
	it('reads the value, the unit and the lock, in linear time', () => {
		expect(parseQuantity('1 1/2%cups')).toEqual(q(1.5, 'cups'));
		expect(parseQuantity(' 2 % kg ')).toEqual(q(2, 'kg'));
		expect(parseQuantity('2%')).toEqual(q(2));
		expect(parseQuantity('=1%tsp')).toEqual(q(1, 'tsp', false));
		expect(parseQuantity(' = 2 % tsp')).toEqual(q(2, 'tsp', false));
		expect(parseQuantity('= %tsp')).toBeNull();
		expectLinear((n) => parseQuantity(`${'1 '.repeat(n / 2)}-x`));
	});
	it('marks text as not scalable, and returns null for nothing', () => {
		expect(parseQuantity('')).toBeNull();
		expect(parseQuantity(' '.repeat(3))).toBeNull();
		expect(parseQuantity(null)).toBeNull();
		expect(parseQuantity(undefined)).toBeNull();
		expect(parseQuantity('%g')).toBeNull();
		expect(parseQuantity('some')).toEqual({ value: { kind: 'text', value: 'some' }, unit: null, scalable: false });
	});
	it('writes quantities and values back', () => {
		expect(quantityToCooklang(q(1.5, 'cups'))).toBe('1.5%cups');
		expect(quantityToCooklang(q(1, 'tsp', false))).toBe('=1%tsp');
		expect(quantityToCooklang(r(2, 3, 'cloves'))).toBe('2-3%cloves');
		expect(quantityToCooklang(q(1 / 3))).toBe('0.333');
		expect(quantityToCooklang(parseQuantity('some'))).toBe('some');
		expect(quantityToCooklang(null)).toBe('');
		expect(valueToCooklang({ kind: 'text', value: 'x' })).toBe('x');
	});
	it('round-trips', () => {
		for (const text of ['2%kg', '=1%tsp', '2-3%cloves', '4', 'a handful']) {
			expect(quantityToCooklang(parseQuantity(text))).toBe(text);
		}
	});
});

describe('scaleQuantity', () => {
	it('multiplies scalable numbers and ranges', () => {
		expect(scaleQuantity(q(2, 'g'), 1.5)).toEqual(q(3, 'g'));
		expect(scaleQuantity(r(2, 3), 2)).toEqual(r(4, 6));
	});
	it('leaves locked, text and missing quantities alone', () => {
		const locked = q(1, 'tsp', false);
		expect(scaleQuantity(locked, 3)).toBe(locked);
		const text = parseQuantity('some');
		expect(scaleQuantity(text, 3)).toBe(text);
		expect(scaleQuantity(null, 3)).toBeNull();
	});
	it('returns the same object for factor 1', () => {
		const one = q(2);
		expect(scaleQuantity(one, 1)).toBe(one);
	});
	it('maps text values to themselves', () => {
		const text = { kind: 'text' as const, value: 'x' };
		expect(mapValue(text, (n) => n * 2)).toBe(text);
	});
});

describe('firstNumber', () => {
	it('returns the lower end', () => {
		expect(firstNumber({ kind: 'number', value: 3 })).toBe(3);
		expect(firstNumber({ kind: 'range', start: 1, end: 2 })).toBe(1);
		expect(firstNumber({ kind: 'text', value: 'x' })).toBeNull();
	});
});

describe('convertQuantity', () => {
	it('converts mass, volume and length to the best unit of the other system', () => {
		for (const [quantity, system, unit, amount] of [
			[q(1, 'cup'), 'metric', 'ml', 236.588],
			[q(5, 'cups'), 'metric', 'l', 1.183],
			[q(100, 'g'), 'imperial', 'oz', 3.527],
			[q(1, 'kg'), 'imperial', 'lb', 2.205],
			[q(3, 'lb'), 'metric', 'kg', 1.361],
			[q(5, 'ml'), 'imperial', 'tsp', 1.014],
			[q(30, 'ml'), 'imperial', 'tbsp', 2.029],
			[q(250, 'ml'), 'imperial', 'cup', 1.057],
			[q(3, 'l'), 'imperial', 'quart', 3.17],
			[q(2, 'in'), 'metric', 'cm', 5.08],
			[q(20, 'cm'), 'imperial', 'in', 7.874]
		] as const) {
			const label = `${quantityText(quantity)} in ${system}`;
			const result = convertQuantity(quantity, system);
			expect(result.unit, label).toBe(unit);
			expect(firstNumber(result.value), label).toBeCloseTo(amount, 2);
		}
		const range = convertQuantity(r(200, 1200, 'g'), 'imperial');
		expect(range.unit).toBe('oz');
		expect(range.value).toMatchObject({ kind: 'range' });
	});
	it('leaves the original, units already in the system, spoons, time, unknown units and text alone', () => {
		const cups = q(1, 'cup');
		expect(convertQuantity(cups, 'original')).toBe(cups);
		const grams = q(100, 'g');
		expect(convertQuantity(grams, 'metric')).toBe(grams);
		for (const quantity of [q(1, 'tbsp'), q(5, 'min'), q(2, 'cloves'), q(2), parseQuantity('some%g')!]) {
			expect(convertQuantity(quantity, 'metric')).toBe(quantity);
			expect(convertQuantity(quantity, 'imperial')).toBe(quantity);
		}
	});
	it('converts temperatures both ways', () => {
		expect(convertQuantity(q(180, '°C'), 'imperial')).toEqual(q(356, '°F'));
		const back = convertQuantity(q(350, '°F'), 'metric');
		expect(back.unit).toBe('°C');
		expect(firstNumber(back.value)).toBeCloseTo(176.67, 1);
	});
});

describe('formatQuantity', () => {
	it('uses fractions for imperial units and counts, and decimals for metric units', () => {
		expect(formatQuantity(q(1.5, 'cups'))).toEqual({ amount: '1½', unit: 'cups' });
		expect(formatQuantity(q(0.5, 'cup'))).toEqual({ amount: '½', unit: 'cup' });
		expect(formatQuantity(q(1.5))).toEqual({ amount: '1½', unit: null });
		expect(formatQuantity(q(1.5, 'kg'))).toEqual({ amount: '1.5', unit: 'kg' });
	});
	it('uses the plural from the upper end', () => {
		expect(formatQuantity(r(1, 2, 'cup'))).toEqual({ amount: '1–2', unit: 'cups' });
	});
	it('keeps unknown units as written, and shows no unit for an empty unit', () => {
		expect(formatQuantity(q(2, 'cloves'))).toEqual({ amount: '2', unit: 'cloves' });
		expect(formatQuantity(q(2, ''))).toEqual({ amount: '2', unit: null });
	});
	it('handles null', () => {
		expect(formatQuantity(null)).toBeNull();
		expect(quantityText(null)).toBe('');
	});
	it('writes text', () => {
		expect(quantityText(q(2, 'g'))).toBe('2 g');
		expect(quantityText(q(3))).toBe('3');
		expect(quantityText(parseQuantity('a handful'))).toBe('a handful');
		expect(formatValue({ kind: 'range', start: 1, end: 2 }, false)).toBe('1–2');
	});
});

describe('addQuantities', () => {
	it('adds amounts with the same unit key in a sensible unit, and keeps the others apart', () => {
		const text = parseQuantity('a pinch')!;
		for (const [amounts, expected] of [
			[[q(200, 'g'), q(0.5, 'kg')], [q(700, 'g')]],
			[[q(600, 'g'), q(0.5, 'kg')], [q(1.1, 'kg')]],
			[[q(600, 'ml'), q(600, 'ml')], [q(1.2, 'l')]],
			[[q(100, 'grams'), q(50, 'grams')], [q(150, 'grams')]],
			[[q(1, 'tsp'), q(1, 'tsp')], [q(2, 'tsp')]],
			[[q(2, 'tbsp'), q(2, 'tbsp')], [q(4, 'tbsp')]],
			[[q(3, 'el'), q(2, 'el')], [q(5, 'el')]],
			[[q(4, 'tsp'), q(4, 'tsp')], [q(8, 'tsp')]],
			[[q(1, 'tbsp'), q(0, 'tsp')], [q(1, 'tbsp')]],
			[[q(30, 'min'), q(30, 'min')], [q(1, 'h')]],
			[
				[q(2), q(3), q(1, 'clove'), q(2, 'Clove')],
				[q(5), q(3, 'clove')]
			],
			[[q(1, 'Pinch'), q(2, 'pinch')], [q(3, 'Pinch')]],
			[[q(2), r(1, 2)], [r(3, 4)]],
			[[q(180, '°C'), q(20, '°C')], [q(200, '°C')]],
			[
				[q(180, '°C'), q(350, '°F')],
				[q(180, '°C'), q(350, '°F')]
			],
			[[q(180, 'C'), q(20, '°C')], [q(200, 'C')]],
			[
				[q(200, 'g'), q(1, 'l')],
				[q(200, 'g'), q(1, 'l')]
			],
			[
				[text, parseQuantity('a pinch'), null, q(1)],
				[q(1), text]
			],
			[
				[text, parseQuantity('some')],
				[text, parseQuantity('some')]
			],
			[[null, null], []]
		] as const) {
			expect(addQuantities([...amounts]), amounts.map((amount) => quantityText(amount)).join(' + ')).toEqual(expected);
		}
	});
	it('adds spoons, metric and imperial amounts in the unit that the sum fills, in each order', () => {
		for (const [amounts, unit, amount] of [
			[[q(1, 'tsp'), q(1, 'tbsp')], 'tbsp', 4 / 3],
			[[q(0.5, 'tbsp'), q(1, 'tsp')], 'tsp', 2.5],
			[[q(2, 'tbsp'), q(100, 'ml')], 'ml', 129.57],
			[[q(4, 'tbsp'), q(1, 'cup')], 'cup', 1.25],
			[[q(1, 'cup'), q(100, 'ml')], 'ml', 336.59],
			[[q(1, 'in'), q(2, 'in')], 'in', 3],
			[[q(1, 'lb'), q(1, 'lb')], 'lb', 2]
		] as const) {
			const label = amounts.map((quantity) => quantityText(quantity)).join(' + ');
			const sum = addQuantities([...amounts]);
			expect(sum, label).toHaveLength(1);
			expect(sum.at(0)!.unit, label).toBe(unit);
			expect(firstNumber(sum.at(0)!.value), label).toBeCloseTo(amount, 2);
			expect(addQuantities(amounts.toReversed()), label).toEqual(sum);
		}
	});
});

it('formatDuration writes minutes as hours and minutes, and nothing for no time', () => {
	for (const [input, expected] of [
		[null, null],
		[0, null],
		[-5, null],
		[NaN, null],
		[45, '45 min'],
		[60, '1 h'],
		[90, '1 h 30 min']
	] as const) {
		expect(formatDuration(input), String(input)).toBe(expected);
	}
});

it('formatClock writes seconds as a clock', () => {
	for (const [input, expected] of [
		[0, '0:00'],
		[5, '0:05'],
		[59.2, '1:00'],
		[600, '10:00'],
		[3661, '1:01:01'],
		[-4, '0:00']
	] as const) {
		expect(formatClock(input), String(input)).toBe(expected);
	}
});

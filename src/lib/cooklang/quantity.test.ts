import { describe, expect, it, test } from 'vitest';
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

describe('roundDecimal / formatDecimal', () => {
	it.each([
		[1234.56, 1235],
		[100.4, 100],
		[99.96, 100],
		[12.34, 12.3],
		[10, 10],
		[1.234, 1.23],
		[0.005, 0.01],
		[-12.34, -12.3]
	])('%s -> %s', (input, expected) => {
		expect(roundDecimal(input)).toBe(expected);
	});

	it('drops trailing zeros', () => {
		expect(formatDecimal(2.5)).toBe('2.5');
		expect(formatDecimal(3)).toBe('3');
	});
});

describe('formatFraction', () => {
	it.each([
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
	])('%s -> %s', (input, expected) => {
		expect(formatFraction(input)).toBe(expected);
	});

	it('picks the formatter', () => {
		expect(formatValue({ kind: 'number', value: 0.5 }, true)).toBe('½');
		expect(formatValue({ kind: 'number', value: 0.5 }, false)).toBe('0.5');
	});
});

describe('parseAmount', () => {
	it.each([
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
	])('%s -> %s', (input, expected) => {
		expect(parseAmount(input)).toBe(expected);
	});
});

describe('parseValue', () => {
	it('reads ranges with any dash', () => {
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
	it('reads numbers', () => {
		expect(parseValue('4')).toEqual({ kind: 'number', value: 4 });
	});
});

describe('parseQuantity / quantityToCooklang', () => {
	it('reads value and unit', () => {
		expect(parseQuantity('1 1/2%cups')).toEqual(q(1.5, 'cups'));
		expect(parseQuantity(' 2 % kg ')).toEqual(q(2, 'kg'));
	});
	it('reads locked quantities', () => {
		expect(parseQuantity('=1%tsp')).toEqual(q(1, 'tsp', false));
		expect(parseQuantity(' = 2 % tsp')).toEqual(q(2, 'tsp', false));
		expect(parseQuantity('= %tsp')).toBeNull();
	});
	it('marks text as not scalable', () => {
		expect(parseQuantity('some')).toEqual({ value: { kind: 'text', value: 'some' }, unit: null, scalable: false });
	});
	it('returns null for nothing', () => {
		expect(parseQuantity('')).toBeNull();
		expect(parseQuantity(' '.repeat(3))).toBeNull();
		expect(parseQuantity(null)).toBeNull();
		expect(parseQuantity(undefined)).toBeNull();
		expect(parseQuantity('%g')).toBeNull();
	});
	it('ignores an empty unit', () => {
		expect(parseQuantity('2%')).toEqual(q(2));
	});
	it('writes quantities back', () => {
		expect(quantityToCooklang(q(1.5, 'cups'))).toBe('1.5%cups');
		expect(quantityToCooklang(q(1, 'tsp', false))).toBe('=1%tsp');
		expect(quantityToCooklang(r(2, 3, 'cloves'))).toBe('2-3%cloves');
		expect(quantityToCooklang(q(1 / 3))).toBe('0.333');
		expect(quantityToCooklang(parseQuantity('some'))).toBe('some');
		expect(quantityToCooklang(null)).toBe('');
	});
	it('round-trips', () => {
		for (const text of ['2%kg', '=1%tsp', '2-3%cloves', '4', 'a handful']) {
			expect(quantityToCooklang(parseQuantity(text))).toBe(text);
		}
	});
	it('writes values', () => {
		expect(valueToCooklang({ kind: 'text', value: 'x' })).toBe('x');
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
	it('keeps the original', () => {
		const cups = q(1, 'cup');
		expect(convertQuantity(cups, 'original')).toBe(cups);
	});
	it('converts cups to millilitres', () => {
		const result = convertQuantity(q(1, 'cup'), 'metric');
		expect(result.unit).toBe('ml');
		expect(firstNumber(result.value)).toBeCloseTo(236.588, 2);
	});
	it('converts large volumes to litres', () => {
		expect(convertQuantity(q(5, 'cups'), 'metric')).toMatchObject({ unit: 'l' });
	});
	it('converts grams to ounces and pounds', () => {
		const oz = convertQuantity(q(100, 'g'), 'imperial');
		expect(oz.unit).toBe('oz');
		expect(firstNumber(oz.value)).toBeCloseTo(3.527, 2);
		expect(convertQuantity(q(1, 'kg'), 'imperial').unit).toBe('lb');
	});
	it('converts pounds to kilograms', () => {
		const kg = convertQuantity(q(3, 'lb'), 'metric');
		expect(kg.unit).toBe('kg');
		expect(firstNumber(kg.value)).toBeCloseTo(1.361, 2);
	});
	it('converts millilitres to spoons and cups', () => {
		expect(convertQuantity(q(5, 'ml'), 'imperial').unit).toBe('tsp');
		expect(convertQuantity(q(30, 'ml'), 'imperial').unit).toBe('tbsp');
		expect(convertQuantity(q(250, 'ml'), 'imperial').unit).toBe('cup');
		expect(convertQuantity(q(3, 'l'), 'imperial').unit).toBe('quart');
	});
	it('picks the unit from the lower end of a range', () => {
		const result = convertQuantity(r(200, 1200, 'g'), 'imperial');
		expect(result.unit).toBe('oz');
		expect(result.value).toMatchObject({ kind: 'range' });
	});
	it('leaves spoons, time, unknown units and text alone', () => {
		for (const quantity of [q(1, 'tbsp'), q(5, 'min'), q(2, 'cloves'), q(2), parseQuantity('some%g')!]) {
			expect(convertQuantity(quantity, 'metric')).toBe(quantity);
			expect(convertQuantity(quantity, 'imperial')).toBe(quantity);
		}
	});
	it('leaves units already in the system alone', () => {
		const grams = q(100, 'g');
		expect(convertQuantity(grams, 'metric')).toBe(grams);
	});
	it('converts temperatures both ways', () => {
		expect(convertQuantity(q(180, '°C'), 'imperial')).toEqual(q(356, '°F'));
		const back = convertQuantity(q(350, '°F'), 'metric');
		expect(back.unit).toBe('°C');
		expect(firstNumber(back.value)).toBeCloseTo(176.67, 1);
	});
	it('converts lengths', () => {
		expect(convertQuantity(q(2, 'in'), 'metric')).toMatchObject({ unit: 'cm' });
		expect(convertQuantity(q(20, 'cm'), 'imperial').unit).toBe('in');
	});
});

describe('formatQuantity', () => {
	it('uses fractions for imperial units and counts', () => {
		expect(formatQuantity(q(1.5, 'cups'))).toEqual({ amount: '1½', unit: 'cups' });
		expect(formatQuantity(q(0.5, 'cup'))).toEqual({ amount: '½', unit: 'cup' });
		expect(formatQuantity(q(1.5))).toEqual({ amount: '1½', unit: null });
	});
	it('uses decimals for metric units', () => {
		expect(formatQuantity(q(1.5, 'kg'))).toEqual({ amount: '1.5', unit: 'kg' });
	});
	it('uses the plural from the upper end', () => {
		expect(formatQuantity(r(1, 2, 'cup'))).toEqual({ amount: '1–2', unit: 'cups' });
	});
	it('keeps unknown units as written', () => {
		expect(formatQuantity(q(2, 'cloves'))).toEqual({ amount: '2', unit: 'cloves' });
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
	it('adds compatible units in a sensible unit', () => {
		expect(addQuantities([q(200, 'g'), q(0.5, 'kg')])).toEqual([q(700, 'g')]);
		expect(addQuantities([q(600, 'g'), q(0.5, 'kg')])).toEqual([q(1.1, 'kg')]);
	});
	it('keeps the original spelling when the unit does not change', () => {
		expect(addQuantities([q(100, 'grams'), q(50, 'grams')])).toEqual([q(150, 'grams')]);
	});
	it('adds spoons', () => {
		expect(addQuantities([q(1, 'tsp'), q(1, 'tsp')])).toEqual([q(2, 'tsp')]);
		expect(addQuantities([q(2, 'tbsp'), q(2, 'tbsp')])).toEqual([q(4, 'tbsp')]);
		expect(addQuantities([q(3, 'el'), q(2, 'el')])).toEqual([q(5, 'el')]);
		expect(addQuantities([q(4, 'tsp'), q(4, 'tsp')])).toEqual([q(8, 'tsp')]);
	});
	it('adds teaspoons and tablespoons in the largest spoon that the sum fills', () => {
		const tbsp = addQuantities([q(1, 'tsp'), q(1, 'tbsp')]).at(0)!;
		expect(tbsp.unit).toBe('tbsp');
		expect(firstNumber(tbsp.value)).toBeCloseTo(4 / 3, 6);
		expect(addQuantities([q(1, 'tbsp'), q(0, 'tsp')])).toEqual([q(1, 'tbsp')]);
		const tsp = addQuantities([q(0.5, 'tbsp'), q(1, 'tsp')]).at(0)!;
		expect(tsp.unit).toBe('tsp');
		expect(firstNumber(tsp.value)).toBeCloseTo(2.5, 6);
	});
	it('adds spoons and metric amounts in metric, in each order', () => {
		const first = addQuantities([q(2, 'tbsp'), q(100, 'ml')]).at(0)!;
		const [second] = addQuantities([q(100, 'ml'), q(2, 'tbsp')]);
		expect(first.unit).toBe('ml');
		expect(firstNumber(first.value)).toBeCloseTo(129.57, 2);
		expect(second).toEqual(first);
	});
	it('adds spoons and imperial amounts in imperial', () => {
		const sum = addQuantities([q(4, 'tbsp'), q(1, 'cup')]).at(0)!;
		expect(sum.unit).toBe('cup');
		expect(firstNumber(sum.value)).toBeCloseTo(1.25, 6);
	});
	it('adds metric and imperial amounts in metric, in each order', () => {
		const first = addQuantities([q(1, 'cup'), q(100, 'ml')]).at(0)!;
		const [second] = addQuantities([q(100, 'ml'), q(1, 'cup')]);
		expect(first.unit).toBe('ml');
		expect(firstNumber(first.value)).toBeCloseTo(336.59, 2);
		expect(second).toEqual(first);
	});
	it('keeps a sum of imperial amounts imperial', () => {
		const inches = addQuantities([q(1, 'in'), q(2, 'in')]).at(0)!;
		expect(inches.unit).toBe('in');
		expect(firstNumber(inches.value)).toBeCloseTo(3, 6);
		const pounds = addQuantities([q(1, 'lb'), q(1, 'lb')]).at(0)!;
		expect(pounds.unit).toBe('lb');
		expect(firstNumber(pounds.value)).toBeCloseTo(2, 6);
	});
	it('picks the clearest time unit', () => {
		expect(addQuantities([q(30, 'min'), q(30, 'min')])).toEqual([q(1, 'h')]);
	});
	it('adds counts and unknown units separately', () => {
		expect(addQuantities([q(2), q(3), q(1, 'clove'), q(2, 'Clove')])).toEqual([q(5), q(3, 'clove')]);
	});
	it('adds ranges end to end', () => {
		expect(addQuantities([q(2), r(1, 2)])).toEqual([r(3, 4)]);
	});
	it('keeps text quantities once', () => {
		const text = parseQuantity('a pinch')!;
		expect(addQuantities([text, parseQuantity('a pinch'), null, q(1)])).toEqual([q(1), text]);
		expect(addQuantities([text, parseQuantity('some')])).toEqual([text, parseQuantity('some')]);
	});
	it('adds unknown units regardless of case', () => {
		expect(addQuantities([q(1, 'Pinch'), q(2, 'pinch')])).toEqual([q(3, 'Pinch')]);
	});
	it('scales metric sums up in metric units', () => {
		expect(addQuantities([q(600, 'ml'), q(600, 'ml')])).toEqual([q(1.2, 'l')]);
	});
	it('keeps temperatures apart', () => {
		expect(addQuantities([q(180, '°C'), q(20, '°C')])).toEqual([q(200, '°C')]);
		expect(addQuantities([q(180, '°C'), q(350, '°F')])).toEqual([q(180, '°C'), q(350, '°F')]);
		expect(addQuantities([q(180, 'C'), q(20, '°C')])).toEqual([q(200, 'C')]);
	});
	it('keeps different dimensions apart', () => {
		expect(addQuantities([q(200, 'g'), q(1, 'l')])).toEqual([q(200, 'g'), q(1, 'l')]);
	});
	it('keeps imperial lengths in inches', () => {
		const sum = addQuantities([q(1, 'in'), q(2, 'in')]).at(0)!;
		expect(sum.unit).toBe('in');
		expect(firstNumber(sum.value)).toBeCloseTo(3, 6);
	});
	it('returns nothing for nothing', () => {
		expect(addQuantities([null, null])).toEqual([]);
	});
});

describe('formatDuration', () => {
	it.each([
		[null, null],
		[0, null],
		[-5, null],
		[NaN, null],
		[45, '45 min'],
		[60, '1 h'],
		[90, '1 h 30 min']
	])('%s -> %s', (input, expected) => {
		expect(formatDuration(input)).toBe(expected);
	});
});

describe('formatClock', () => {
	it.each([
		[0, '0:00'],
		[5, '0:05'],
		[59.2, '1:00'],
		[600, '10:00'],
		[3661, '1:01:01'],
		[-4, '0:00']
	])('%s -> %s', (input, expected) => {
		expect(formatClock(input)).toBe(expected);
	});
});

const LONG = 50_000;

const isFast = (run: () => unknown): boolean => {
	const start = performance.now();
	run();
	return performance.now() - start < 100;
};

describe('linear time on long text', () => {
	it('parses amounts and ranges', () => {
		expect(isFast(() => parseAmount(`${'1'.repeat(LONG)} x`))).toBe(true);
		expect(isFast(() => parseQuantity(`${'1 '.repeat(LONG / 2)}-x`))).toBe(true);
	});
});

test('formatQuantity shows no unit for an empty unit', () => {
	expect(formatQuantity({ value: { kind: 'number', value: 2 }, unit: '', scalable: true })).toEqual({ amount: '2', unit: null });
});

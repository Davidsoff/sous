import { describe, expect, it } from 'vitest';
import { amountInBase, bestUnit, convertTemperature, findUnit, fromBase, toBase, toSeconds, unitById, unitKey, unitLabel } from './units';

describe('findUnit / unitKey', () => {
	it('finds a unit by its id or an alias, else null, and gives a known unit the key of its dimension and others their text', () => {
		for (const [alias, id] of [
			['g', 'g'],
			['Grams', 'g'],
			[' kg ', 'kg'],
			['L', 'l'],
			['cups', 'cup'],
			['c', 'cup'],
			['t', 'tsp'],
			['T', 'tbsp'],
			['C', '°C'],
			['el', 'tbsp'],
			['tl', 'tsp'],
			['fl oz', 'fl oz'],
			['fl. oz.', 'fl oz'],
			['fl. oz', 'fl oz'],
			['fl.oz', 'fl oz'],
			['minutes', 'min'],
			['uur', 'h']
		]) {
			expect(findUnit(alias)?.id, alias).toBe(id);
		}
		expect(findUnit('clove')).toBeNull();
		expect(findUnit(null)).toBeNull();
		expect(findUnit(undefined)).toBeNull();
		expect(findUnit('')).toBeNull();
		// Names of object members are not units.
		expect(findUnit('toString')).toBeNull();
		expect(unitKey('constructor')).toBe('unit:constructor');
		expect(unitKey('g')).toBe('dim:mass');
		expect(unitKey(' KG ')).toBe('dim:mass');
		expect(unitKey('cups')).toBe('dim:volume');
		expect(unitKey('°C')).toBe('dim:temperature');
		expect(unitKey(' Cloves ')).toBe('unit:cloves');
		expect(unitKey('')).toBe('unit:');
		expect(unitKey(null)).toBe('unit:');
		expect(unitKey(undefined)).toBe('unit:');
	});
});

describe('unitById', () => {
	it('throws for unknown ids', () => {
		expect(() => unitById('nope')).toThrow('Unknown unit id: nope');
	});
});

describe('unitLabel', () => {
	it('pluralises above one', () => {
		const cup = unitById('cup');
		expect(unitLabel(cup, 1)).toBe('cup');
		expect(unitLabel(cup, 0.5)).toBe('cup');
		expect(unitLabel(cup, 2)).toBe('cups');
	});
});

describe('base conversion', () => {
	it('round trips', () => {
		const lb = unitById('lb');
		expect(toBase(1, lb)).toBeCloseTo(453.592, 2);
		expect(fromBase(453.59237, lb)).toBeCloseTo(1, 5);
	});
});

describe('convertTemperature', () => {
	it('converts both ways and keeps same units', () => {
		const c = unitById('°C');
		const f = unitById('°F');
		expect(convertTemperature(100, c, f)).toBe(212);
		expect(convertTemperature(212, f, c)).toBe(100);
		expect(convertTemperature(50, c, c)).toBe(50);
	});
});

describe('bestUnit', () => {
	it('picks the largest unit of the system that the amount reaches', () => {
		for (const [base, dimension, system, id] of [
			[999, 'mass', 'metric', 'g'],
			[1000, 'mass', 'metric', 'kg'],
			[453, 'mass', 'imperial', 'oz'],
			[454, 'mass', 'imperial', 'lb'],
			[453.59237, 'mass', 'imperial', 'lb'],
			[999, 'volume', 'metric', 'ml'],
			[1000, 'volume', 'metric', 'l'],
			[14, 'volume', 'imperial', 'tsp'],
			[15, 'volume', 'imperial', 'tbsp'],
			[14.5, 'volume', 'imperial', 'tbsp'],
			[58, 'volume', 'imperial', 'tbsp'],
			[59, 'volume', 'imperial', 'cup'],
			[1893, 'volume', 'imperial', 'cup'],
			[1894, 'volume', 'imperial', 'quart'],
			[30, 'time', 'metric', 's'],
			[60, 'time', 'metric', 'min'],
			[3600, 'time', 'metric', 'h'],
			[86_400, 'time', 'metric', 'd'],
			[0, 'temperature', 'metric', '°C'],
			[0, 'temperature', 'imperial', '°F'],
			[9, 'length', 'metric', 'mm'],
			[10, 'length', 'metric', 'cm'],
			[10, 'length', 'imperial', 'in'],
			[-1500, 'mass', 'metric', 'kg']
		] as const) {
			expect(bestUnit(base, dimension, system).id, `${String(base)} ${dimension} ${system}`).toBe(id);
		}
	});
});

describe('toSeconds', () => {
	it('converts time units', () => {
		expect(toSeconds(10, 'minutes')).toBe(600);
		expect(toSeconds(1.5, 'h')).toBe(5400);
		expect(toSeconds(30, 'sec')).toBe(30);
	});
	it('returns null for other units', () => {
		expect(toSeconds(1, 'kg')).toBeNull();
		expect(toSeconds(1, null)).toBeNull();
	});
});

describe('amountInBase', () => {
	it('converts known units to the base unit and keeps other amounts', () => {
		expect(amountInBase(2, 'kg')).toBe(2000);
		expect(amountInBase(3, 'cloves')).toBe(3);
		expect(amountInBase(3, null)).toBe(3);
	});
});

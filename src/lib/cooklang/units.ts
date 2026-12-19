import { defined } from './defined';

export type Dimension = 'mass' | 'volume' | 'time' | 'temperature' | 'length';
type MeasureSystem = 'metric' | 'imperial' | 'both';

export interface UnitDefinition {
	id: string;
	dimension: Dimension;
	// Multiplier to the dimension's base unit (g, ml, s, mm). Unused for temperature.
	toBase: number;
	system: MeasureSystem;
	singular: string;
	plural: string;
	// Show amounts as fractions (½ cup) rather than decimals (0.5 l).
	fractions: boolean;
}

const definitions: [UnitDefinition, string[]][] = [
	[
		{ id: 'mg', dimension: 'mass', toBase: 0.001, system: 'metric', singular: 'mg', plural: 'mg', fractions: false },
		['mg', 'milligram', 'milligrams', 'milligramme', 'milligrammes']
	],
	[
		{ id: 'g', dimension: 'mass', toBase: 1, system: 'metric', singular: 'g', plural: 'g', fractions: false },
		['g', 'gr', 'gram', 'grams', 'gramme', 'grammes', 'grammen']
	],
	[
		{ id: 'kg', dimension: 'mass', toBase: 1000, system: 'metric', singular: 'kg', plural: 'kg', fractions: false },
		['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms', 'kilogramme', 'kilogrammes']
	],
	[
		{ id: 'oz', dimension: 'mass', toBase: 28.349523125, system: 'imperial', singular: 'oz', plural: 'oz', fractions: true },
		['oz', 'ounce', 'ounces']
	],
	[
		{ id: 'lb', dimension: 'mass', toBase: 453.59237, system: 'imperial', singular: 'lb', plural: 'lb', fractions: true },
		['lb', 'lbs', 'pound', 'pounds']
	],
	[
		{ id: 'ml', dimension: 'volume', toBase: 1, system: 'metric', singular: 'ml', plural: 'ml', fractions: false },
		['ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters', 'milliliter']
	],
	[
		{ id: 'cl', dimension: 'volume', toBase: 10, system: 'metric', singular: 'cl', plural: 'cl', fractions: false },
		['cl', 'centilitre', 'centilitres', 'centiliter', 'centiliters']
	],
	[
		{ id: 'dl', dimension: 'volume', toBase: 100, system: 'metric', singular: 'dl', plural: 'dl', fractions: false },
		['dl', 'decilitre', 'decilitres', 'deciliter', 'deciliters']
	],
	[
		{ id: 'l', dimension: 'volume', toBase: 1000, system: 'metric', singular: 'l', plural: 'l', fractions: false },
		['l', 'ltr', 'litre', 'litres', 'liter', 'liters']
	],
	[
		{ id: 'tsp', dimension: 'volume', toBase: 4.92892159375, system: 'both', singular: 'tsp', plural: 'tsp', fractions: true },
		['tsp', 'tsps', 'teaspoon', 'teaspoons', 'tl', 'theelepel', 'theelepels', 'teelöffel']
	],
	[
		{ id: 'tbsp', dimension: 'volume', toBase: 14.78676478125, system: 'both', singular: 'tbsp', plural: 'tbsp', fractions: true },
		['tbsp', 'tbsps', 'tbs', 'tbl', 'tablespoon', 'tablespoons', 'el', 'eetlepel', 'eetlepels', 'esslöffel']
	],
	[
		{ id: 'fl oz', dimension: 'volume', toBase: 29.5735295625, system: 'imperial', singular: 'fl oz', plural: 'fl oz', fractions: true },
		['fl oz', 'fl. oz.', 'fl. oz', 'fl.oz', 'floz', 'fluid ounce', 'fluid ounces']
	],
	[
		{ id: 'cup', dimension: 'volume', toBase: 236.5882365, system: 'imperial', singular: 'cup', plural: 'cups', fractions: true },
		['cup', 'cups', 'c']
	],
	[
		{ id: 'pint', dimension: 'volume', toBase: 473.176473, system: 'imperial', singular: 'pint', plural: 'pints', fractions: true },
		['pint', 'pints', 'pt']
	],
	[
		{ id: 'quart', dimension: 'volume', toBase: 946.352946, system: 'imperial', singular: 'quart', plural: 'quarts', fractions: true },
		['quart', 'quarts', 'qt']
	],
	[
		{ id: 'gallon', dimension: 'volume', toBase: 3785.411784, system: 'imperial', singular: 'gallon', plural: 'gallons', fractions: true },
		['gallon', 'gallons', 'gal']
	],
	[
		{ id: 's', dimension: 'time', toBase: 1, system: 'both', singular: 'sec', plural: 'sec', fractions: false },
		['s', 'sec', 'secs', 'second', 'seconds', 'seconde', 'seconden']
	],
	[
		{ id: 'min', dimension: 'time', toBase: 60, system: 'both', singular: 'min', plural: 'min', fractions: false },
		['min', 'mins', 'minute', 'minutes', 'minuut', 'minuten']
	],
	[
		{ id: 'h', dimension: 'time', toBase: 3600, system: 'both', singular: 'hour', plural: 'hours', fractions: true },
		['h', 'hr', 'hrs', 'hour', 'hours', 'uur', 'uren']
	],
	[
		{ id: 'd', dimension: 'time', toBase: 86_400, system: 'both', singular: 'day', plural: 'days', fractions: true },
		['d', 'day', 'days', 'dag', 'dagen']
	],
	[
		{ id: '°C', dimension: 'temperature', toBase: 1, system: 'metric', singular: '°C', plural: '°C', fractions: false },
		['°c', 'ºc', 'celsius', 'degrees celsius']
	],
	[
		{ id: '°F', dimension: 'temperature', toBase: 1, system: 'imperial', singular: '°F', plural: '°F', fractions: false },
		['°f', 'ºf', 'f', 'fahrenheit', 'degrees fahrenheit']
	],
	[
		{ id: 'mm', dimension: 'length', toBase: 1, system: 'metric', singular: 'mm', plural: 'mm', fractions: false },
		['mm', 'millimetre', 'millimetres', 'millimeter', 'millimeters']
	],
	[
		{ id: 'cm', dimension: 'length', toBase: 10, system: 'metric', singular: 'cm', plural: 'cm', fractions: false },
		['cm', 'centimetre', 'centimetres', 'centimeter', 'centimeters']
	],
	[
		{ id: 'in', dimension: 'length', toBase: 25.4, system: 'imperial', singular: 'inch', plural: 'inches', fractions: true },
		['in', 'inch', 'inches', '"']
	]
];

const byAlias = new Map<string, UnitDefinition>();
const byId = new Map<string, UnitDefinition>();
for (const [definition, aliases] of definitions) {
	byId.set(definition.id, definition);
	for (const alias of aliases) byAlias.set(alias, definition);
}

// Case matters only where cooks use it to tell units apart: `t`/`T` and `C`.
const caseSensitive: Record<string, string> = { t: 'tsp', T: 'tbsp', C: '°C' };

export function findUnit(unit: string | null | undefined): UnitDefinition | null {
	if (!unit) return null;
	const trimmed = unit.trim();
	const exact = caseSensitive[trimmed];
	return exact ? defined(byId.get(exact)) : (byAlias.get(trimmed.toLowerCase()) ?? null);
}

// Amounts with the same key can be compared: a known unit gives its dimension, any other unit its own text.
export function unitKey(unit: string | null | undefined): string {
	const definition = findUnit(unit);
	return definition ? `dim:${definition.dimension}` : `unit:${(unit ?? '').trim().toLowerCase()}`;
}

export function amountInBase(amount: number, unit: string | null | undefined): number {
	const definition = findUnit(unit);
	return definition ? toBase(amount, definition) : amount;
}

export function unitById(id: string): UnitDefinition {
	const definition = byId.get(id);
	if (!definition) throw new Error(`Unknown unit id: ${id}`);
	return definition;
}

export function unitLabel(definition: UnitDefinition, amount: number): string {
	return amount > 1 ? definition.plural : definition.singular;
}

export function toBase(value: number, definition: UnitDefinition): number {
	return value * definition.toBase;
}

export function fromBase(value: number, definition: UnitDefinition): number {
	return value / definition.toBase;
}

export function convertTemperature(value: number, from: UnitDefinition, to: UnitDefinition): number {
	if (from.id === to.id) return value;
	return from.id === '°C' ? (value * 9) / 5 + 32 : ((value - 32) * 5) / 9;
}

function massUnit(magnitude: number, system: 'metric' | 'imperial'): string {
	if (system === 'metric') return magnitude >= 1000 ? 'kg' : 'g';
	return magnitude >= 453.59237 ? 'lb' : 'oz';
}

function volumeUnit(magnitude: number, system: 'metric' | 'imperial'): string {
	if (system === 'metric') return magnitude >= 1000 ? 'l' : 'ml';
	if (magnitude < 14.5) return 'tsp';
	if (magnitude < 59) return 'tbsp';
	return magnitude <= 1893 ? 'cup' : 'quart';
}

function timeUnit(magnitude: number): string {
	if (magnitude >= 86_400) return 'd';
	if (magnitude >= 3600) return 'h';
	return magnitude >= 60 ? 'min' : 's';
}

function lengthUnit(magnitude: number, system: 'metric' | 'imperial'): string {
	if (system === 'imperial') return 'in';
	return magnitude >= 10 ? 'cm' : 'mm';
}

function bestUnitId(magnitude: number, dimension: Dimension, system: 'metric' | 'imperial'): string {
	switch (dimension) {
		case 'mass': {
			return massUnit(magnitude, system);
		}
		case 'volume': {
			return volumeUnit(magnitude, system);
		}
		case 'time': {
			return timeUnit(magnitude);
		}
		case 'temperature': {
			return system === 'metric' ? '°C' : '°F';
		}
		case 'length': {
			return lengthUnit(magnitude, system);
		}
	}
}

export function bestUnit(base: number, dimension: Dimension, system: 'metric' | 'imperial'): UnitDefinition {
	return unitById(bestUnitId(Math.abs(base), dimension, system));
}

export function toSeconds(value: number, unit: string | null): number | null {
	const definition = findUnit(unit);
	return definition?.dimension === 'time' ? value * definition.toBase : null;
}

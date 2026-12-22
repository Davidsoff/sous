import { defined, groupsOf } from './defined';
import type { Quantity, QuantityValue, UnitSystem } from './types';
import { bestUnit, convertTemperature, findUnit, fromBase, toBase, unitById, unitKey, unitLabel, type UnitDefinition } from './units';

const FRACTIONS: [number, string][] = [
	[1 / 8, '⅛'],
	[1 / 4, '¼'],
	[1 / 3, '⅓'],
	[3 / 8, '⅜'],
	[1 / 2, '½'],
	[5 / 8, '⅝'],
	[2 / 3, '⅔'],
	[3 / 4, '¾'],
	[7 / 8, '⅞']
];

const FRACTION_TOLERANCE = 0.02;

export function roundDecimal(value: number): number {
	const magnitude = Math.abs(value);
	// Stryker disable next-line EqualityOperator: at exactly 100 and 10 every branch rounds to the same value
	if (magnitude >= 100) return Math.round(value);
	// Stryker disable next-line EqualityOperator: see above
	if (magnitude >= 10) return Math.round(value * 10) / 10;
	return Math.round(value * 100) / 100;
}

export function formatDecimal(value: number): string {
	return String(roundDecimal(value));
}

export function formatFraction(value: number): string {
	if (value < 0) return `-${formatFraction(-value)}`;
	const whole = Math.floor(value);
	const rest = value - whole;
	if (rest < FRACTION_TOLERANCE) return String(whole);
	if (1 - rest < FRACTION_TOLERANCE) return String(whole + 1);
	for (const [fraction, glyph] of FRACTIONS) {
		if (Math.abs(rest - fraction) < FRACTION_TOLERANCE) {
			return whole === 0 ? glyph : `${String(whole)}${glyph}`;
		}
	}
	return formatDecimal(value);
}

const NUMBER = String.raw`\d+(?:[,.]\d+)?`;
const FRACTION = String.raw`\d+\s*/\s*\d+`;
const MIXED = String.raw`\d+\s+\d+\s*/\s*\d+`;
const AMOUNT = `${MIXED}|${FRACTION}|${NUMBER}`;
const AMOUNT_RE = new RegExp(`^(?:${AMOUNT})$`, 'v');
const RANGE_RE = new RegExp(String.raw`^(?<start>${AMOUNT})\s*[\-–—]\s*(?<end>${AMOUNT})$`, 'v');

// `2`, `1.5`, `1,5`, `1/2` and `1 1/2`.
export function parseAmount(text: string): number | null {
	const trimmed = text.trim();
	if (!AMOUNT_RE.test(trimmed)) return null;
	// AMOUNT_RE already checked the whole text, so these patterns need no end anchor.
	const mixed = /^(?<whole>\d+)\s+(?<top>\d+)\s*\/\s*(?<bottom>\d+)/v.exec(trimmed);
	if (mixed?.groups) {
		const { whole, top, bottom } = mixed.groups;
		const den = Number(bottom);
		return den === 0 ? null : Number(whole) + Number(top) / den;
	}
	const { top, bottom } = groupsOf(/^(?<top>\d+)\s*\/\s*(?<bottom>\d+)/v.exec(trimmed));
	if (bottom !== undefined) {
		const den = Number(bottom);
		return den === 0 ? null : Number(top) / den;
	}
	return Number(trimmed.replace(',', '.'));
}

export function parseValue(text: string): QuantityValue {
	const trimmed = text.trim();
	const range = RANGE_RE.exec(trimmed);
	if (range?.groups) {
		const { start: from, end: to } = range.groups;
		const start = parseAmount(defined(from));
		const end = parseAmount(defined(to));
		if (start !== null && end !== null) return { kind: 'range', start, end };
	}
	const value = parseAmount(trimmed);
	return value === null ? { kind: 'text', value: trimmed } : { kind: 'number', value };
}

// The inside of Cooklang braces, like `1 1/2%cups`, `=1%tsp` or `2-3`.
export function parseQuantity(text: string | null | undefined): Quantity | null {
	if (text === null || text === undefined) return null;
	let body = text.trim();
	const isLocked = body.startsWith('=');
	if (isLocked) body = body.slice(1);
	const percent = body.indexOf('%');
	const valueText = percent === -1 ? body : body.slice(0, percent);
	if (valueText.trim() === '') return null;
	const unitText = percent === -1 ? '' : body.slice(percent + 1).trim();
	const value = parseValue(valueText);
	return {
		value,
		unit: unitText === '' ? null : unitText,
		scalable: !isLocked && value.kind !== 'text'
	};
}

function cooklangNumber(value: number): string {
	return String(Math.round(value * 1000) / 1000);
}

export function valueToCooklang(value: QuantityValue): string {
	switch (value.kind) {
		case 'number': {
			return cooklangNumber(value.value);
		}
		case 'range': {
			return `${cooklangNumber(value.start)}-${cooklangNumber(value.end)}`;
		}
		case 'text': {
			return value.value;
		}
	}
}

export function quantityToCooklang(quantity: Quantity | null): string {
	if (!quantity) return '';
	const lock = quantity.scalable || quantity.value.kind === 'text' ? '' : '=';
	const unit = quantity.unit ? `%${quantity.unit}` : '';
	return `${lock}${valueToCooklang(quantity.value)}${unit}`;
}

export function mapValue(value: QuantityValue, function_: (n: number) => number): QuantityValue {
	switch (value.kind) {
		case 'number': {
			return { kind: 'number', value: function_(value.value) };
		}
		case 'range': {
			return { kind: 'range', start: function_(value.start), end: function_(value.end) };
		}
		case 'text': {
			return value;
		}
	}
}

export function scaleQuantity(quantity: Quantity | null, factor: number): Quantity | null {
	return factor === 1 || !quantity?.scalable ? quantity : { ...quantity, value: mapValue(quantity.value, (n) => n * factor) };
}

export function firstNumber(value: Exclude<QuantityValue, { kind: 'text' }>): number;
export function firstNumber(value: QuantityValue): number | null;
export function firstNumber(value: QuantityValue): number | null {
	if (value.kind === 'number') return value.value;
	if (value.kind === 'range') return value.start;
	return null;
}

export function convertQuantity(quantity: Quantity, system: UnitSystem): Quantity {
	if (system === 'original' || quantity.value.kind === 'text') return quantity;
	const from = findUnit(quantity.unit);
	// Time units and spoons are system 'both', so they never convert.
	if (!from || from.system === system || from.system === 'both') return quantity;
	if (from.dimension === 'temperature') {
		const to = bestUnit(0, 'temperature', system);
		return {
			...quantity,
			unit: to.id,
			value: mapValue(quantity.value, (n) => convertTemperature(n, from, to))
		};
	}
	const lower = firstNumber(quantity.value);
	const to = bestUnit(toBase(lower, from), from.dimension, system);
	return {
		...quantity,
		unit: to.id,
		value: mapValue(quantity.value, (n) => fromBase(toBase(n, from), to))
	};
}

export interface FormattedQuantity {
	amount: string;
	unit: string | null;
}

function displayUnit(unit: string | null, definition: UnitDefinition | null, amount: number | null): string | null {
	if (definition) return unitLabel(definition, amount ?? 1);
	return unit === '' ? null : unit;
}

export function formatValue(value: QuantityValue, isFractions: boolean): string {
	const format = isFractions ? formatFraction : formatDecimal;
	switch (value.kind) {
		case 'number': {
			return format(value.value);
		}
		case 'range': {
			return `${format(value.start)}–${format(value.end)}`;
		}
		case 'text': {
			return value.value;
		}
	}
}

export function formatQuantity(quantity: Quantity | null): FormattedQuantity | null {
	if (!quantity) return null;
	const definition = findUnit(quantity.unit);
	const isFractions = definition ? definition.fractions : true;
	const amount = formatValue(quantity.value, isFractions);
	const last = quantity.value.kind === 'range' ? quantity.value.end : firstNumber(quantity.value);
	return { amount, unit: displayUnit(quantity.unit, definition, last) };
}

export function quantityText(quantity: Quantity | null): string {
	const formatted = formatQuantity(quantity);
	if (!formatted) return '';
	return formatted.unit ? `${formatted.amount} ${formatted.unit}` : formatted.amount;
}

type Bounds = [number, number];

function bounds(value: QuantityValue): Bounds | null {
	if (value.kind === 'number') return [value.value, value.value];
	if (value.kind === 'range') return [value.start, value.end];
	return null;
}

function fromBounds([start, end]: Bounds): QuantityValue {
	return start === end ? { kind: 'number', value: start } : { kind: 'range', start, end };
}

interface Bucket {
	sum: Bounds;
	unit: string | null;
	definitions: UnitDefinition[];
	// A sum of fixed amounts is fixed. A sum with one scalable amount is scalable.
	scalable: boolean;
}

const SPOONS = new Set(['tsp', 'tbsp']);

function sumUnit(definitions: UnitDefinition[], base: number): UnitDefinition {
	const first = defined(definitions[0]);
	// A sum of spoons only stays in spoons: the largest spoon, if the sum fills one.
	if (definitions.every((definition) => SPOONS.has(definition.id))) {
		const [smallest, largest] = definitions.length > 1 ? [unitById('tsp'), unitById('tbsp')] : [first, first];
		return base >= largest.toBase ? largest : smallest;
	}
	const system = definitions.some((definition) => definition.system === 'metric') ? 'metric' : 'imperial';
	return bestUnit(base, first.dimension, system);
}

function addToBuckets(buckets: Map<string, Bucket>, quantity: Quantity, range: Bounds): void {
	const definition = findUnit(quantity.unit);
	// °C and °F share a dimension but do not add up.
	const key = definition?.dimension === 'temperature' ? definition.id : unitKey(quantity.unit);
	const base: Bounds = definition ? [toBase(range[0], definition), toBase(range[1], definition)] : range;
	const existing = buckets.get(key);
	if (!existing) {
		buckets.set(key, { sum: base, unit: quantity.unit, definitions: definition ? [definition] : [], scalable: quantity.scalable });
		return;
	}
	existing.sum = [existing.sum[0] + base[0], existing.sum[1] + base[1]];
	existing.scalable ||= quantity.scalable;
	if (definition && !existing.definitions.includes(definition)) existing.definitions.push(definition);
}

function bucketQuantity(bucket: Bucket): Quantity {
	if (bucket.definitions.length === 0) return { value: fromBounds(bucket.sum), unit: bucket.unit, scalable: bucket.scalable };
	const target = sumUnit(bucket.definitions, bucket.sum[0]);
	return {
		value: fromBounds([fromBase(bucket.sum[0], target), fromBase(bucket.sum[1], target)]),
		unit: target === bucket.definitions[0] ? bucket.unit : target.id,
		scalable: bucket.scalable
	};
}

// Amounts in convertible units are summed (200 g + 0.5 kg = 700 g); amounts that can't be added stay separate.
// The sum is metric if one amount is metric, else imperial. The input order does not matter.
export function addQuantities(quantities: (Quantity | null)[]): Quantity[] {
	const buckets = new Map<string, Bucket>();
	const texts: Quantity[] = [];
	for (const quantity of quantities) {
		if (!quantity) continue;
		const range = bounds(quantity.value);
		if (range) addToBuckets(buckets, quantity, range);
		else if (texts.every((t) => quantityToCooklang(t) !== quantityToCooklang(quantity))) texts.push(quantity);
	}
	return [...Array.from(buckets.values(), (bucket) => bucketQuantity(bucket)), ...texts];
}

export function formatDuration(minutes: number | null): string | null {
	if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) return null;
	const hours = Math.floor(minutes / 60);
	const rest = Math.round(minutes % 60);
	if (hours === 0) return `${String(rest)} min`;
	return rest === 0 ? `${String(hours)} h` : `${String(hours)} h ${String(rest)} min`;
}

export function formatClock(totalSeconds: number): string {
	const seconds = Math.max(0, Math.ceil(totalSeconds));
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = seconds % 60;
	const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
	const ss = String(s).padStart(2, '0');
	return h > 0 ? `${String(h)}:${mm}:${ss}` : `${mm}:${ss}`;
}

import { parseAmount } from './quantity';
import type { Quantity, QuantityValue } from './types';
import { findUnit } from './units';

export interface IngredientLine {
	name: string;
	quantity: Quantity | null;
	note: string | null;
	optional: boolean;
}

const VULGAR: Record<string, string> = {
	'½': '1/2',
	'⅓': '1/3',
	'⅔': '2/3',
	'¼': '1/4',
	'¾': '3/4',
	'⅕': '1/5',
	'⅖': '2/5',
	'⅗': '3/5',
	'⅘': '4/5',
	'⅙': '1/6',
	'⅚': '5/6',
	'⅛': '1/8',
	'⅜': '3/8',
	'⅝': '5/8',
	'⅞': '7/8'
};

/** Words that count things rather than measure them; kept as the unit, as written. */
const COUNT_UNITS = new Set(
	[
		'bag', 'bags', 'bottle', 'bottles', 'box', 'boxes', 'bunch', 'bunches', 'can', 'cans', 'carton', 'cartons',
		'clove', 'cloves', 'cube', 'cubes', 'dash', 'dashes', 'drop', 'drops', 'fillet', 'fillets', 'handful',
		'handfuls', 'head', 'heads', 'jar', 'jars', 'knob', 'knobs', 'leaf', 'leaves', 'package', 'packages',
		'packet', 'packets', 'pinch', 'pinches', 'piece', 'pieces', 'pkg', 'rasher', 'rashers', 'scoop', 'scoops',
		'sheet', 'sheets', 'slice', 'slices', 'splash', 'sprig', 'sprigs', 'stalk', 'stalks', 'stick', 'sticks',
		'tin', 'tins',
		// Dutch
		'blik', 'blikje', 'blikjes', 'bos', 'bosje', 'handje', 'plak', 'plakjes', 'snufje', 'snuf', 'stuk', 'stuks',
		'takje', 'takjes', 'teen', 'teentje', 'teentjes', 'zakje', 'zakjes'
	]
);

// The fraction comes first so `1/2 kg` isn't read as 1 followed by `/2 kg`.
const NUMBER = String.raw`\d+\s*/\s*\d+|\d+(?:[.,]\d+)?(?:\s+\d+\s*/\s*\d+)?`;
const AMOUNT_RE = new RegExp(String.raw`^(${NUMBER})(?:\s*(?:-|–|—|to|tot)\s*(${NUMBER}))?(?![\d/])`, 'i');

export function normalizeFractions(text: string): string {
	return text
		.replace(/(\d)\s*([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/g, (_, digit: string, f: string) => `${digit} ${VULGAR[f]}`)
		.replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, (f) => VULGAR[f])
		.replace(/(\d)\s*⁄\s*(\d)/g, '$1/$2');
}

function ingredientUnit(word: string): string | null {
	const def = findUnit(word);
	if (def && def.dimension !== 'time' && def.dimension !== 'temperature') return def.id === 'in' ? 'inch' : word;
	const lower = word.toLowerCase();
	return COUNT_UNITS.has(lower) ? lower : null;
}

/** Reads a unit at the start of `rest`, trying two words before one. */
function readUnit(rest: string): { unit: string; length: number } | null {
	const words = /^(\S+)(?:\s+(\S+))?/.exec(rest);
	if (!words) return null;
	if (words[2]) {
		const two = `${words[1]} ${words[2]}`.replace(/\.$/, '');
		const unit = ingredientUnit(two);
		if (unit) return { unit, length: words[0].length };
	}
	const one = words[1].replace(/\.$/, '');
	const unit = ingredientUnit(one);
	return unit ? { unit, length: words[1].length } : null;
}

function cleanName(name: string): string {
	return name
		.replace(/[{}@#~]/g, '')
		.replace(/^of\s+/i, '')
		.replace(/^van\s+/i, '')
		.replace(/\s+/g, ' ')
		.replace(/[\s,;:.]+$/, '')
		.trim();
}

/**
 * Splits a written ingredient like `1 ½ cups flour, sifted` or `2 (400 g) cans tomatoes`
 * into a name, an amount and a note.
 */
export function parseIngredientLine(input: string): IngredientLine {
	let text = normalizeFractions(input)
		.replace(/^\s*(?:[-•*▢□☐]|\d+[.)](?=\s))\s*/, '')
		.replace(/\s+/g, ' ')
		.trim();
	const notes: string[] = [];
	let optional = false;

	text = text.replace(/\s*\(([^)]*)\)/g, (_, inner: string) => {
		const note = inner.trim();
		if (/^optional$/i.test(note)) optional = true;
		else if (note) notes.push(note);
		return '';
	});

	let quantity: Quantity | null = null;
	const amount = AMOUNT_RE.exec(text);
	const article = /^an?\s+(?=\S)/i.exec(text);
	if (amount || article) {
		const head = amount ? amount[0] : article![0];
		let rest = text.slice(head.length).trimStart();
		const unit = readUnit(rest);
		const attached = amount !== null && /^\S/.test(text.slice(head.length));
		if ((amount && (!attached || unit)) || unit) {
			let value: QuantityValue;
			if (amount) {
				const start = parseAmount(amount[1].replace(/\s*\/\s*/, '/'))!;
				const end = amount[2] ? parseAmount(amount[2].replace(/\s*\/\s*/, '/'))! : null;
				value = end === null ? { kind: 'number', value: start } : { kind: 'range', start, end };
			} else {
				value = { kind: 'number', value: 1 };
			}
			if (unit) rest = rest.slice(unit.length).trimStart();
			quantity = { value, unit: unit ? unit.unit : null, scalable: true };
			text = rest;
		}
	}

	const comma = text.indexOf(',');
	let name = comma === -1 ? text : text.slice(0, comma);
	if (comma !== -1) {
		const note = text.slice(comma + 1).trim();
		if (/^optional$/i.test(note)) optional = true;
		else if (note) notes.unshift(note);
	}
	const toTaste = /\s+(to taste|naar smaak)$/i.exec(name);
	if (toTaste) {
		name = name.slice(0, toTaste.index);
		notes.push(toTaste[1]);
	}
	return { name: cleanName(name) || cleanName(input), quantity, note: notes.length ? notes.join('; ') : null, optional };
}

function cooklangAmount(quantity: Quantity): string {
	const n = (value: number) => String(Math.round(value * 1000) / 1000);
	const value = quantity.value;
	const amount = value.kind === 'number' ? n(value.value) : value.kind === 'range' ? `${n(value.start)}-${n(value.end)}` : value.value;
	return quantity.unit ? `${amount}%${quantity.unit}` : amount;
}

/** Writes an ingredient as a Cooklang `@` token. */
export function ingredientToken(ingredient: { name: string; quantity: Quantity | null; note?: string | null; optional?: boolean }): string {
	const name = cleanName(ingredient.name) || 'ingredient';
	const quantity = ingredient.quantity ? cooklangAmount(ingredient.quantity) : '';
	const single = /^[\p{L}\p{N}_-]+$/u.test(name);
	const braces = quantity || !single ? `{${quantity}}` : '';
	const note = ingredient.note ? `(${ingredient.note.replace(/[()]/g, '')})` : '';
	return `@${ingredient.optional ? '?' : ''}${name}${braces}${note}`;
}

const AMOUNT_TEXT_RE = new RegExp(String.raw`^(${NUMBER})(?:\s*(?:-|–|—|to|tot)\s*(${NUMBER}))?\s*(.*)$`, 'i');

/** Reads an amount typed into a form, like `500 g`, `1 1/2 cups` or `a little`. */
export function parseAmountText(input: string): Quantity | null {
	const text = normalizeFractions(input).replace(/\s+/g, ' ').trim();
	if (!text) return null;
	const match = AMOUNT_TEXT_RE.exec(text);
	const start = match && parseAmount(match[1].replace(/\s*\/\s*/, '/'));
	const end = match?.[2] ? parseAmount(match[2].replace(/\s*\/\s*/, '/')) : undefined;
	if (!match || start === null || end === null) return { value: { kind: 'text', value: text }, unit: null, scalable: false };
	const value: QuantityValue = end === undefined ? { kind: 'number', value: start } : { kind: 'range', start, end };
	return { value, unit: match[3].replace(/[{}%@#~]/g, '').trim() || null, scalable: true };
}

/** Writes a quantity back the way someone would type it, the opposite of `parseAmountText`. */
export function amountText(quantity: Quantity | null): string {
	if (!quantity) return '';
	const amount = cooklangAmount({ ...quantity, unit: null });
	return quantity.unit ? `${amount} ${quantity.unit}` : amount;
}

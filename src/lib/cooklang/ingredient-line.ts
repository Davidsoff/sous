import { defined, NO_GROUPS } from './defined';
import { parseAmount, valueToCooklang } from './quantity';
import { trimEndWhile } from './text';
import type { Quantity, QuantityValue } from './types';
import { findUnit } from './units';

export interface IngredientLine {
	name: string;
	quantity: Quantity | null;
	note: string | null;
	optional: boolean;
}

const VULGAR = new Map([
	['½', '1/2'],
	['⅓', '1/3'],
	['⅔', '2/3'],
	['¼', '1/4'],
	['¾', '3/4'],
	['⅕', '1/5'],
	['⅖', '2/5'],
	['⅗', '3/5'],
	['⅘', '4/5'],
	['⅙', '1/6'],
	['⅚', '5/6'],
	['⅛', '1/8'],
	['⅜', '3/8'],
	['⅝', '5/8'],
	['⅞', '7/8']
]);

// Words that count things rather than measure them; kept as the unit, as written.
const COUNT_UNITS = new Set([
	'bag',
	'bags',
	'bottle',
	'bottles',
	'box',
	'boxes',
	'bunch',
	'bunches',
	'can',
	'cans',
	'carton',
	'cartons',
	'clove',
	'cloves',
	'cube',
	'cubes',
	'dash',
	'dashes',
	'drop',
	'drops',
	'fillet',
	'fillets',
	'handful',
	'handfuls',
	'head',
	'heads',
	'jar',
	'jars',
	'knob',
	'knobs',
	'leaf',
	'leaves',
	'package',
	'packages',
	'packet',
	'packets',
	'pinch',
	'pinches',
	'piece',
	'pieces',
	'pkg',
	'rasher',
	'rashers',
	'scoop',
	'scoops',
	'sheet',
	'sheets',
	'slice',
	'slices',
	'splash',
	'sprig',
	'sprigs',
	'stalk',
	'stalks',
	'stick',
	'sticks',
	'tin',
	'tins',
	// Dutch
	'blik',
	'blikje',
	'blikjes',
	'bos',
	'bosje',
	'handje',
	'plak',
	'plakjes',
	'snufje',
	'snuf',
	'stuk',
	'stuks',
	'takje',
	'takjes',
	'teen',
	'teentje',
	'teentjes',
	'zakje',
	'zakjes'
]);

// The fraction comes first so `1/2 kg` isn't read as 1 followed by `/2 kg`.
const NUMBER = String.raw`\d+\s*/\s*\d+|\d+(?:[,.]\d+)?(?:\s+\d+\s*/\s*\d+)?`;
const AMOUNT_PREFIX = String.raw`^(?<start>${NUMBER})(?:\s*(?:[\-–—]|to|tot)\s*(?<end>${NUMBER}))?`;
const AMOUNT_RE = new RegExp(String.raw`${AMOUNT_PREFIX}(?![\d\/])`, 'iv');
const AMOUNT_PREFIX_RE = new RegExp(AMOUNT_PREFIX, 'iv');

export function normalizeFractions(text: string): string {
	return text
		.replaceAll(/(?<=\d)\s*(?=[¼½¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/gv, ' ')
		.replaceAll(/[¼½¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/gv, (fraction) => defined(VULGAR.get(fraction)))
		.replaceAll(/(?<top>\d)\s*⁄\s*(?<bottom>\d)/gv, '$<top>/$<bottom>');
}

function ingredientUnit(word: string): string | null {
	const definition = findUnit(word);
	if (definition && definition.dimension !== 'time' && definition.dimension !== 'temperature')
		return definition.id === 'in' ? 'inch' : word;
	const lower = word.toLowerCase();
	return COUNT_UNITS.has(lower) ? lower : null;
}

// Looks up the word as written first, so aliases that end in a period (`fl. oz.`) match.
function unitWord(word: string): string | null {
	return ingredientUnit(word) ?? ingredientUnit(word.replace(/\.$/v, ''));
}

// Tries two words before one.
function readUnit(rest: string): { unit: string; length: number } | null {
	const words = /(?<first>\S+)(?:\s+(?<second>\S+))?/v.exec(rest);
	if (!words?.groups) return null;
	const { first, second } = words.groups;
	const word = defined(first);
	if (second) {
		const unit = unitWord(`${word} ${second}`);
		if (unit) return { unit, length: words[0].length };
	}
	const unit = unitWord(word);
	return unit ? { unit, length: word.length } : null;
}

function cleanName(name: string): string {
	return trimEndWhile(
		name
			.replaceAll(/[#@\{\}~]/gv, '')
			.replace(/^of\s+/iv, '')
			.replace(/^van\s+/iv, '')
			.replaceAll(/\s+/gv, ' '),
		/[\s,.:;]/v
	).trim();
}

// Same result as text.replaceAll(/\s*\(([^)]*)\)/g, …) in linear time: each `(` takes the next `)`.
function removeParentheses(text: string, notes: string[]): { text: string; isOptional: boolean } {
	let result = '';
	let from = 0;
	let isOptional = false;
	let open = text.indexOf('(');
	let close = open === -1 ? -1 : text.indexOf(')', open + 1);
	while (close !== -1) {
		result += text.slice(from, open).trimEnd();
		const note = text.slice(open + 1, close).trim();
		if (/^optional$/iv.test(note)) isOptional = true;
		else if (note) notes.push(note);
		from = close + 1;
		open = text.indexOf('(', from);
		close = open === -1 ? -1 : text.indexOf(')', open + 1);
	}
	return { text: result + text.slice(from), isOptional };
}

function amountValue(amount: RegExpExecArray): QuantityValue | null {
	const { start: from, end: to } = defined<Partial<Record<string, string>>>(amount.groups);
	const start = parseAmount(defined(from));
	if (start === null) return null;
	const end = to === undefined ? null : parseAmount(to);
	return end === null ? { kind: 'number', value: start } : { kind: 'range', start, end };
}

// An amount (`2`, `1-2`) or an article (`a`, `an`), then a unit. Without a unit, an amount needs a space after it.
function readQuantity(text: string): { quantity: Quantity; rest: string } | null {
	const amount = AMOUNT_RE.exec(text);
	const head = amount?.[0] ?? /^an?\s+(?=\S)/iv.exec(text)?.[0];
	if (head === undefined) return null;
	const after = text.slice(head.length);
	const rest = after.trimStart();
	const unit = readUnit(rest);
	if (!unit && (!amount || /^\S/v.test(after))) return null;
	const value = amount ? amountValue(amount) : { kind: 'number' as const, value: 1 };
	// A zero denominator (`1/0`) is no amount.
	if (!value) return null;
	return { quantity: { value, unit: unit ? unit.unit : null, scalable: true }, rest: unit ? rest.slice(unit.length).trimStart() : rest };
}

export function parseIngredientLine(input: string): IngredientLine {
	const notes: string[] = [];
	const cleaned = removeParentheses(
		normalizeFractions(input)
			.replace(/^\s*(?:[*\-•□▢☐]|\d+[\).](?=\s))\s*/v, '')
			.replaceAll(/\s+/gv, ' ')
			.trim(),
		notes
	);
	let isOptional = cleaned.isOptional;
	const read = readQuantity(cleaned.text);
	const text = read ? read.rest : cleaned.text;

	const comma = text.indexOf(',');
	let name = comma === -1 ? text : text.slice(0, comma);
	const commaNote = comma === -1 ? '' : text.slice(comma + 1).trim();
	if (/^optional$/iv.test(commaNote)) isOptional = true;
	// Same result as /\s+(naar smaak|to taste)$/i in linear time.
	const toTaste = /(?<phrase>naar smaak|to taste)$/iv.exec(name);
	if (toTaste?.groups) {
		const { phrase } = toTaste.groups;
		const before = name.slice(0, toTaste.index);
		if (before.trimEnd() !== before) {
			name = before.trimEnd();
			notes.push(defined(phrase));
		}
	}
	const allNotes = commaNote && !/^optional$/iv.test(commaNote) ? [commaNote, ...notes] : notes;
	return {
		name: cleanName(name) || cleanName(input),
		quantity: read ? read.quantity : null,
		note: allNotes.length > 0 ? allNotes.join('; ') : null,
		optional: isOptional
	};
}

function cooklangAmount(quantity: Quantity): string {
	const amount = valueToCooklang(quantity.value);
	return quantity.unit ? `${amount}%${quantity.unit}` : amount;
}

export function ingredientToken(ingredient: { name: string; quantity: Quantity | null; note?: string | null; optional?: boolean }): string {
	const name = cleanName(ingredient.name) || 'ingredient';
	const quantity = ingredient.quantity ? cooklangAmount(ingredient.quantity) : '';
	const isSingle = /^[\p{L}\p{N}\-_]+$/v.test(name);
	const braces = quantity || !isSingle ? `{${quantity}}` : '';
	const note = ingredient.note ? `(${ingredient.note.replaceAll(/[\(\)]/gv, '')})` : '';
	return `@${ingredient.optional ? '?' : ''}${name}${braces}${note}`;
}

export function parseAmountText(input: string): Quantity | null {
	const text = normalizeFractions(input).replaceAll(/\s+/gv, ' ').trim();
	if (!text) return null;
	// The text has no line breaks, so the old trailing `\s*(.*)$` took the rest of the text.
	const match = AMOUNT_PREFIX_RE.exec(text);
	const { start: from, end: to } = match?.groups ?? NO_GROUPS;
	const start = from === undefined ? null : parseAmount(from);
	const end = to === undefined ? undefined : parseAmount(to);
	if (!match || start === null || end === null) return { value: { kind: 'text', value: text }, unit: null, scalable: false };
	const value: QuantityValue = end === undefined ? { kind: 'number', value: start } : { kind: 'range', start, end };
	const unit = text
		.slice(match[0].length)
		.replaceAll(/[#%@\{\}~]/gv, '')
		.trim();
	return { value, unit: unit || null, scalable: true };
}

export function amountText(quantity: Quantity | null): string {
	if (!quantity) return '';
	const amount = valueToCooklang(quantity.value);
	return quantity.unit ? `${amount} ${quantity.unit}` : amount;
}

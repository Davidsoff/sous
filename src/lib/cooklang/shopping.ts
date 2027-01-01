import { normalizeName } from './aisle';
import { groupsOf } from './defined';
import { stripComments } from './menu';
import { parseQuantity, quantityToCooklang } from './quantity';
import type { Quantity } from './types';

interface ShoppingSelection {
	name: string;
	quantity: Quantity | null;
}

export interface ShoppingReference {
	kind: 'ref';
	path: string;
	quantity: Quantity | null;
	optional: boolean;
	selections: ShoppingSelection[];
	children: ShoppingReference[];
}

export interface ShoppingFree {
	kind: 'item';
	name: string;
	quantity: Quantity | null;
}

export type ShoppingEntry = ShoppingReference | ShoppingFree;

// `.` in a regex does not match these characters.
const LINE_BREAK = /[\n\r\u{2028}\u{2029}]/v;
const NOT_LINE_BREAK = /[^\n\r\u{2028}\u{2029}]/v;

// Same result as /^(.*?)\{([^}]*)\}$/ in linear time: the first `{` after the last inner `}`.
export function splitNameQuantity(text: string): { name: string; quantity: Quantity | null } {
	const close = text.length - 1;
	const open = text.endsWith('}') ? text.indexOf('{', text.lastIndexOf('}', close - 1) + 1) : -1;
	const name = text.slice(0, open);
	return open === -1 || LINE_BREAK.test(name)
		? { name: text, quantity: null }
		: { name: name.trim(), quantity: parseQuantity(text.slice(open + 1, close)) };
}

function indentLevel(line: string): number {
	const leading = line.slice(0, line.length - line.trimStart().length);
	return Math.floor(leading.replaceAll('\t', '  ').length / 2);
}

export function parseShoppingList(text: string): ShoppingEntry[] {
	const entries: ShoppingEntry[] = [];
	const stack: ShoppingReference[] = [];
	for (const line of stripComments(text).split(/\r?\n/v)) {
		const content = line.trim();
		if (!content) continue;
		const level = indentLevel(line);
		while (stack.length > level) stack.pop();
		const parent = stack.at(-1);
		const { item } = groupsOf(/^\?\s+(?<item>.*)/v.exec(content));
		// A top-level `? x` line has no parent to select from, so it reads as `x`.
		const selections = item !== undefined && parent ? parent.selections : null;
		const { name, quantity } = splitNameQuantity(item ?? content);
		if (name.startsWith('./')) {
			const ref: ShoppingReference = {
				kind: 'ref',
				path: name.slice(2),
				quantity,
				optional: selections !== null,
				selections: [],
				children: []
			};
			(parent?.children ?? entries).push(ref);
			stack.length = level;
			stack.push(ref);
		} else if (selections) {
			selections.push({ name, quantity });
		} else if (name) {
			entries.push({ kind: 'item', name, quantity });
		}
	}
	return entries;
}

export function braces(quantity: Quantity | null): string {
	const text = quantityToCooklang(quantity);
	return text ? `{${text}}` : '';
}

function serializeReference(ref: ShoppingReference, level: number, lines: string[]) {
	const indent = '  '.repeat(level);
	lines.push(`${indent}${ref.optional ? '? ' : ''}./${ref.path}${braces(ref.quantity)}`);
	for (const selection of ref.selections) {
		lines.push(`${indent}  ? ${selection.name}${braces(selection.quantity)}`);
	}
	for (const child of ref.children) serializeReference(child, level + 1, lines);
}

export function serializeShoppingList(entries: ShoppingEntry[]): string {
	const lines: string[] = [];
	for (const entry of entries) {
		if (entry.kind === 'ref') {
			serializeReference(entry, 0, lines);
		} else {
			lines.push(`${entry.name}${braces(entry.quantity)}`);
		}
	}
	return lines.length > 0 ? lines.join('\n') + '\n' : '';
}

// Same result as /^\s*([+-])\s+(.+?)\s*$/ in linear time. trim() removes the characters that \s matches.
// A sign and only white space gives the name "": `.+?` takes one white space character.
function checkedEntry(line: string): { name: string; isChecked: boolean } | null {
	const start = line.trimStart();
	const [sign] = start;
	const tail = start.slice(1);
	const name = tail.trim();
	const hasName = name === '' ? NOT_LINE_BREAK.test(tail.slice(1)) : !LINE_BREAK.test(name);
	return hasName && (sign === '+' || sign === '-') && tail.trimStart() !== tail ? { name, isChecked: sign === '+' } : null;
}

// The log is append-only, so the last `+`/`-` line for a name wins.
export function parseChecked(text: string): Map<string, boolean> {
	const state = new Map<string, boolean>();
	for (const line of text.split(/\r?\n/v)) {
		const entry = checkedEntry(line);
		if (entry) state.set(normalizeName(entry.name), entry.isChecked);
	}
	return state;
}

export function checkLine(name: string, checked: boolean): string {
	return `${checked ? '+' : '-'} ${name.trim()}\n`;
}

export function compactChecked(state: Map<string, boolean>, current: Iterable<string>): string {
	const keep = new Set([...current].map((name) => normalizeName(name)));
	const lines = [...state].filter(([name, checked]) => checked && keep.has(name)).map(([name]) => checkLine(name, true));
	return lines.join('');
}

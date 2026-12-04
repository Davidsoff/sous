import { normalizeName } from './aisle';
import { stripComments } from './menu';
import { parseQuantity, quantityToCooklang } from './quantity';
import type { Quantity } from './types';

export interface ShoppingSelection {
	name: string;
	quantity: Quantity | null;
}

export interface ShoppingRef {
	kind: 'ref';
	path: string;
	quantity: Quantity | null;
	optional: boolean;
	selections: ShoppingSelection[];
	children: ShoppingRef[];
}

export interface ShoppingFree {
	kind: 'item';
	name: string;
	quantity: Quantity | null;
}

export type ShoppingEntry = ShoppingRef | ShoppingFree;

function splitNameQuantity(text: string): { name: string; quantity: Quantity | null } {
	const match = /^(.*?)\{([^}]*)\}\s*$/.exec(text);
	if (!match) return { name: text.trim(), quantity: null };
	return { name: match[1].trim(), quantity: parseQuantity(match[2]) };
}

function indentLevel(line: string): number {
	const leading = /^[ \t]*/.exec(line)?.[0] ?? '';
	return Math.floor(leading.replace(/\t/g, '  ').length / 2);
}

/** Parses a `.shopping-list` file: nested recipe references, `?` selection lines and free-hand items. */
export function parseShoppingList(text: string): ShoppingEntry[] {
	const entries: ShoppingEntry[] = [];
	const stack: ShoppingRef[] = [];
	for (const line of stripComments(text).split(/\r?\n/)) {
		const content = line.trim();
		if (!content) continue;
		const level = indentLevel(line);
		while (stack.length > level) stack.pop();
		const parent = level > 0 ? stack[stack.length - 1] : undefined;
		const selection = /^\?\s+(.*)$/.exec(content);
		if (selection && parent) {
			const { name, quantity } = splitNameQuantity(selection[1]);
			if (name.startsWith('./')) {
				const ref: ShoppingRef = { kind: 'ref', path: name.slice(2), quantity, optional: true, selections: [], children: [] };
				parent.children.push(ref);
				stack.length = level;
				stack.push(ref);
			} else {
				parent.selections.push({ name, quantity });
			}
			continue;
		}
		const { name, quantity } = splitNameQuantity(selection ? selection[1] : content);
		if (name.startsWith('./')) {
			const ref: ShoppingRef = { kind: 'ref', path: name.slice(2), quantity, optional: false, selections: [], children: [] };
			if (parent) {
				parent.children.push(ref);
			} else {
				entries.push(ref);
			}
			stack.length = level;
			stack.push(ref);
		} else if (name) {
			entries.push({ kind: 'item', name, quantity });
		}
	}
	return entries;
}

function braces(quantity: Quantity | null): string {
	const text = quantityToCooklang(quantity);
	return text ? `{${text}}` : '';
}

function serializeRef(ref: ShoppingRef, level: number, lines: string[]) {
	const indent = '  '.repeat(level);
	lines.push(`${indent}${ref.optional ? '? ' : ''}./${ref.path}${braces(ref.quantity)}`);
	for (const selection of ref.selections) {
		lines.push(`${indent}  ? ${selection.name}${braces(selection.quantity)}`);
	}
	for (const child of ref.children) serializeRef(child, level + 1, lines);
}

export function serializeShoppingList(entries: ShoppingEntry[]): string {
	const lines: string[] = [];
	for (const entry of entries) {
		if (entry.kind === 'ref') {
			serializeRef(entry, 0, lines);
		} else {
			lines.push(`${entry.name}${braces(entry.quantity)}`);
		}
	}
	return lines.length ? lines.join('\n') + '\n' : '';
}

/** Replays a `.shopping-checked` log; the last `+`/`-` line for a name wins. */
export function parseChecked(text: string): Map<string, boolean> {
	const state = new Map<string, boolean>();
	for (const line of text.split(/\r?\n/)) {
		const match = /^\s*([+-])\s+(.+?)\s*$/.exec(line);
		if (match) state.set(normalizeName(match[2]), match[1] === '+');
	}
	return state;
}

export function checkLine(name: string, checked: boolean): string {
	return `${checked ? '+' : '-'} ${name.trim()}\n`;
}

/** Rewrites the log with one `+` line per checked ingredient still on the list. */
export function compactChecked(state: Map<string, boolean>, current: Iterable<string>): string {
	const keep = new Set([...current].map(normalizeName));
	const lines = [...state.entries()]
		.filter(([name, checked]) => checked && keep.has(name))
		.map(([name]) => checkLine(name, true));
	return lines.join('');
}

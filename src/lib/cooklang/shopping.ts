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
	const match = /^(.*?)\{([^}]*)\}$/.exec(text);
	return match ? { name: match[1].trim(), quantity: parseQuantity(match[2]) } : { name: text, quantity: null };
}

function indentLevel(line: string): number {
	const leading = line.slice(0, line.length - line.trimStart().length);
	return Math.floor(leading.replaceAll('\t', '  ').length / 2);
}

export function parseShoppingList(text: string): ShoppingEntry[] {
	const entries: ShoppingEntry[] = [];
	const stack: ShoppingRef[] = [];
	for (const line of stripComments(text).split(/\r?\n/)) {
		const content = line.trim();
		if (!content) continue;
		const level = indentLevel(line);
		while (stack.length > level) stack.pop();
		const parent = stack.at(-1);
		const selection = /^\?\s+(.*)/.exec(content);
		// A top-level `? x` line has no parent to select from, so it reads as `x`.
		const selections = selection && parent ? parent.selections : null;
		const { name, quantity } = splitNameQuantity(selection ? selection[1] : content);
		if (name.startsWith('./')) {
			const ref: ShoppingRef = { kind: 'ref', path: name.slice(2), quantity, optional: selections !== null, selections: [], children: [] };
			if (parent) parent.children.push(ref);
			else entries.push(ref);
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

function braces(quantity: Quantity | null): string {
	const text = quantityToCooklang(quantity);
	return text ? `{${text}}` : '';
}

function serializeReference(ref: ShoppingRef, level: number, lines: string[]) {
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

// The log is append-only, so the last `+`/`-` line for a name wins.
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

export function compactChecked(state: Map<string, boolean>, current: Iterable<string>): string {
	const keep = new Set([...current].map(normalizeName));
	const lines = [...state].filter(([name, checked]) => checked && keep.has(name)).map(([name]) => checkLine(name, true));
	return lines.join('');
}

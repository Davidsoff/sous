import { normalizeName } from '../cooklang/aisle';
import { firstNumber, quantityText } from '../cooklang/quantity';
import { OTHER, type ShoppingGroup, type ShoppingRow } from '../cooklang/shopping-list';
import type { Quantity } from '../cooklang/types';

// Commas only split when a space follows, so "1,5 kg potatoes" stays one item.
export function splitItems(text: string): string[] {
	return text
		.split(/\r?\n|;|,(?=\s)/)
		.map((item) => item.trim())
		.filter(Boolean);
}

export function isChecked(row: ShoppingRow, overrides: ReadonlyMap<string, boolean>): boolean {
	return overrides.get(row.key) ?? row.checked;
}

/** Applies pending check-offs, sinks checked rows to the end of each group and optionally hides them. */
export function arrangeGroups(groups: ShoppingGroup[], overrides: ReadonlyMap<string, boolean>, hideChecked: boolean): ShoppingGroup[] {
	const arranged: ShoppingGroup[] = [];
	for (const group of groups) {
		const rows = group.rows.map((row) => ({ ...row, checked: isChecked(row, overrides) }));
		const open = rows.filter((row) => !row.checked);
		const done = hideChecked ? [] : rows.filter((row) => row.checked);
		if (open.length + done.length > 0) arranged.push({ name: group.name, rows: [...open, ...done] });
	}
	return arranged;
}

export function countRows(groups: ShoppingGroup[], overrides: ReadonlyMap<string, boolean>): { total: number; checked: number } {
	let total = 0;
	let checked = 0;
	for (const group of groups) {
		for (const row of group.rows) {
			total++;
			if (isChecked(row, overrides)) checked++;
		}
	}
	return { total, checked };
}

export function amountText(quantities: Quantity[]): string {
	return quantities.map(quantityText).filter(Boolean).join(' + ');
}

/** The short facts shown under an item: amounts, optional amounts, recipes that need it and pantry stock. */
export function rowNotes(row: ShoppingRow): string[] {
	const notes: string[] = [];
	const amount = amountText(row.quantities);
	const optional = amountText(row.optionalQuantities);
	if (amount) notes.push(amount);
	if (optional) notes.push(`${optional} optional`);
	else if (row.optionalOnly) notes.push('Optional');
	if (row.sources.length) notes.push(`For ${row.sources.join(', ')}`);
	if (row.pantry) notes.push(`In pantry: ${row.pantry}`);
	return notes;
}

/** The servings a recipe on the list is shopped for, or null when its amount isn't a number of servings. */
export function entryServings(quantity: Quantity | null, recipeServings: number | null): number | null {
	const base = recipeServings ?? 1;
	if (!quantity) return base;
	const amount = firstNumber(quantity.value);
	if (amount === null) return null;
	const unit = quantity.unit?.trim().toLowerCase() ?? '';
	if (!unit) return amount * base;
	return unit === 'servings' || unit === 'serving' ? amount : null;
}

export function servingsQuantity(servings: number): string {
	return `${servings}%servings`;
}

/** Aisle names to offer when moving an item: the configured ones, then any other group on the list. */
export function aisleOptions(categories: string[], groups: ShoppingGroup[]): string[] {
	const seen = new Set<string>();
	const options: string[] = [];
	for (const name of [...categories, ...groups.map((group) => group.name)]) {
		const key = normalizeName(name);
		if (!key || name === OTHER || seen.has(key)) continue;
		seen.add(key);
		options.push(name.trim());
	}
	return options;
}

export function aisleOf(groups: ShoppingGroup[], key: string): string | null {
	const group = groups.find((g) => g.rows.some((row) => row.key === key));
	return group && group.name !== OTHER ? group.name : null;
}

export interface AutoRefreshOptions {
	refresh: () => Promise<unknown>;
	busy: () => boolean;
	onError: (error: unknown) => void;
	interval?: number;
	target?: EventTarget;
	document?: EventTarget & { visibilityState: DocumentVisibilityState };
}

/** Refreshes on window focus, when the tab becomes visible and on an interval while visible; returns a stop function. */
export function startAutoRefresh(options: AutoRefreshOptions): () => void {
	const target = options.target ?? window;
	const doc = options.document ?? document;
	let running = false;
	const tick = () => {
		if (running || doc.visibilityState !== 'visible' || options.busy()) return;
		running = true;
		options
			.refresh()
			.catch(options.onError)
			.finally(() => (running = false));
	};
	const timer = setInterval(tick, options.interval ?? 30_000);
	target.addEventListener('focus', tick);
	doc.addEventListener('visibilitychange', tick);
	return () => {
		clearInterval(timer);
		target.removeEventListener('focus', tick);
		doc.removeEventListener('visibilitychange', tick);
	};
}

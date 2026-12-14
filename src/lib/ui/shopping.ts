import { normalizeName } from '../cooklang/aisle';
import { isServingsUnit } from '../cooklang/dinner';
import { firstNumber, quantityText } from '../cooklang/quantity';
import { ADDED_BY_HAND, OTHER, type AisleGroup, type ShoppingItem } from '../cooklang/shopping-view';
import type { Quantity } from '../cooklang/types';
import { isPlanWeek } from './plan';

// Commas only split when a space follows, so "1,5 kg potatoes" stays one item.
export function splitItems(text: string): string[] {
	return text
		.split(/\r?\n|;|,(?=\s)/v)
		.map((item) => item.trim())
		.filter(Boolean);
}

export function isChecked(row: ShoppingItem, overrides: ReadonlyMap<string, boolean>): boolean {
	return overrides.get(row.key) ?? row.checked;
}

export function arrangeGroups(groups: AisleGroup[], overrides: ReadonlyMap<string, boolean>, shouldHideChecked: boolean): AisleGroup[] {
	const arranged: AisleGroup[] = [];
	for (const group of groups) {
		const items = group.items.map((item) => ({ ...item, checked: isChecked(item, overrides) }));
		const open = items.filter((item) => !item.checked);
		const done = shouldHideChecked ? [] : items.filter((item) => item.checked);
		if (open.length + done.length > 0) arranged.push({ name: group.name, items: [...open, ...done] });
	}
	return arranged;
}

export function countRows(groups: AisleGroup[], overrides: ReadonlyMap<string, boolean>): { total: number; checked: number } {
	let total = 0;
	let checked = 0;
	for (const group of groups) {
		for (const item of group.items) {
			total++;
			if (isChecked(item, overrides)) checked++;
		}
	}
	return { total, checked };
}

export function quantitiesText(quantities: Quantity[]): string {
	return quantities
		.map((quantity) => quantityText(quantity))
		.filter(Boolean)
		.join(' + ');
}

export function rowNotes(row: ShoppingItem): string[] {
	const notes: string[] = [];
	const amount = quantitiesText(row.quantities);
	const optional = quantitiesText(row.optionalQuantities);
	if (amount) notes.push(amount);
	if (optional) notes.push(`${optional} optional`);
	else if (row.optionalOnly) notes.push('Optional');
	const recipes = row.sources.filter((source) => source !== ADDED_BY_HAND);
	if (recipes.length > 0) notes.push(`For ${recipes.join(', ')}`);
	if (recipes.length < row.sources.length) notes.push(ADDED_BY_HAND);
	if (row.pantry) notes.push(`In pantry: ${row.pantry}`);
	return notes;
}

// Unlike entryServings in plan.ts, a recipe without servings counts as 1.
export function listServings(quantity: Quantity | null, recipeServings: number | null): number | null {
	const base = recipeServings ?? 1;
	if (!quantity) return base;
	const amount = firstNumber(quantity.value);
	if (amount === null) return null;
	if (!quantity.unit?.trim()) return amount * base;
	return isServingsUnit(quantity.unit) ? amount : null;
}

export function menuHint(quantity: Quantity | null): string {
	const amount = quantityText(quantity);
	if (!amount) return 'Week menu';
	return quantity?.unit?.trim() ? `Week menu · ${amount}` : `Week menu × ${amount}`;
}

export function menuWeek(path: string): string | null {
	const { week } = /(?:^|\/)(?<week>\d{4}-W\d{2})\.menu$/v.exec(path)?.groups ?? {};
	return week && isPlanWeek(week) ? week : null;
}

export function aisleOptions(categories: string[], groups: AisleGroup[]): string[] {
	const seen = new Set<string>();
	const options: string[] = [];
	const add = (name: string) => {
		const key = normalizeName(name);
		if (!key || name === OTHER || seen.has(key)) return;
		seen.add(key);
		options.push(name.trim());
	};
	for (const name of categories) add(name);
	for (const group of groups) add(group.name);
	return options;
}

export function aisleOf(groups: AisleGroup[], key: string): string | null {
	const group = groups.find((g) => g.items.some((item) => item.key === key));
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

export function startAutoRefresh(options: AutoRefreshOptions): () => void {
	const target = options.target ?? globalThis;
	const document_ = options.document ?? document;
	let isRunning = false;
	const run = async () => {
		isRunning = true;
		try {
			await options.refresh();
		} catch (error) {
			options.onError(error);
		} finally {
			isRunning = false;
		}
	};
	const tick = () => {
		if (isRunning || document_.visibilityState !== 'visible' || options.busy()) return;
		void run();
	};
	const timer = setInterval(tick, options.interval ?? 30_000);
	target.addEventListener('focus', tick);
	document_.addEventListener('visibilitychange', tick);
	return () => {
		clearInterval(timer);
		target.removeEventListener('focus', tick);
		document_.removeEventListener('visibilitychange', tick);
	};
}

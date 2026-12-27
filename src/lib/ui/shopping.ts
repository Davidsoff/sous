import { normalizeName, OTHER_AISLE } from '../cooklang/aisle';
import { groupsOf } from '../cooklang/defined';
import { servingsAmount, servingsLabel } from '../cooklang/dinner';
import { addQuantities, quantityText, quantityToCooklang } from '../cooklang/quantity';
import type { AisleGroup, ListedAmount, ShoppingItem, ShoppingUse, ShoppingView } from '../cooklang/shopping-view';
import type { ReviewItem } from '../cooklang/supermarket';
import type { Quantity } from '../cooklang/types';
import { isPlanWeek } from './plan';

// Commas only split when a space follows, so "1,5 kg potatoes" stays one item.
export function splitItems(text: string): string[] {
	return text
		.split(/\r?\n|;|,(?=\s)/v)
		.map((item) => item.trim())
		.filter(Boolean);
}

// A check-off that waits for the server shows at once, before the view from the server has it.
export function isShownChecked(item: ShoppingItem, overrides: ReadonlyMap<string, boolean>): boolean {
	return overrides.get(item.key) ?? item.checked;
}

export function arrangeGroups(groups: AisleGroup[], overrides: ReadonlyMap<string, boolean>, shouldHideChecked: boolean): AisleGroup[] {
	const arranged: AisleGroup[] = [];
	for (const group of groups) {
		const items = group.items.map((item) => ({ ...item, checked: isShownChecked(item, overrides) }));
		const open = items.filter((item) => !item.checked);
		const done = shouldHideChecked ? [] : items.filter((item) => item.checked);
		if (open.length + done.length > 0) arranged.push({ name: group.name, items: [...open, ...done] });
	}
	return arranged;
}

export function countItems(groups: AisleGroup[], overrides: ReadonlyMap<string, boolean>): { total: number; checked: number } {
	let total = 0;
	let checked = 0;
	for (const group of groups) {
		for (const item of group.items) {
			total++;
			if (isShownChecked(item, overrides)) checked++;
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

// The last date covers each use, so the shopper can compare it with a best-before date. A past date does not help in the shop.
export function neededOn(item: ShoppingItem, today: string): string | null {
	const last = item.uses.findLast((use) => use.date !== null)?.date ?? null;
	return last !== null && last >= today ? last : null;
}

// The number of days besides the last one. It counts days, not recipes, and also days before today.
export function otherDays(item: ShoppingItem): number {
	return Math.max(0, item.uses.filter((use) => use.date !== null).length - 1);
}

export function useNotes(use: ShoppingUse): string[] {
	const amounts: [Quantity[], string][] = [
		[use.quantities, use.atHome.length > 0 ? ' to buy' : ''],
		[use.atHome, ' at home'],
		[use.optionalQuantities, ' optional'],
		[use.optionalAtHome, ' optional, at home']
	];
	const notes: string[] = [];
	for (const [quantities, suffix] of amounts) {
		const text = quantitiesText(quantities);
		if (text) notes.push(`${text}${suffix}`);
	}
	if (use.optionalOnly && use.optionalQuantities.length + use.optionalAtHome.length === 0) notes.push('Optional');
	if (use.covered && use.atHome.length + use.optionalAtHome.length === 0) notes.push('At home');
	return notes;
}

export function itemNotes(item: Omit<ReviewItem, 'key' | 'name' | 'product' | 'neverHere' | 'proposals' | 'goneProduct'>): string[] {
	const notes: string[] = [];
	const amount = quantitiesText(item.quantities);
	const optional = quantitiesText(item.optionalQuantities);
	if (amount) notes.push(amount);
	if (optional) notes.push(`${optional} optional`);
	else if (item.optionalOnly) notes.push('Optional');
	if (item.sources.length > 0) notes.push(`For ${item.sources.join(', ')}`);
	if (item.loose) notes.push('Added by hand');
	if (item.pantry) notes.push(`In pantry: ${item.pantry}`);
	return notes;
}

// For an item that is partly in basket. Its other amounts are what is left to buy.
export function inBasketNotes(item: ShoppingItem): string[] {
	if (item.inBasket.length === 0) return [];
	const amount = quantitiesText(addQuantities(item.inBasket.flatMap(({ quantities }) => quantities)));
	return [amount ? `${amount} in basket` : 'Partly in basket'];
}

export interface BasketGroup {
	supermarket: string;
	items: { item: ShoppingItem; notes: string[]; hasMissing: boolean }[];
}

// The items in the basket of each supermarket, also the items with a missing amount.
export function basketGroups(view: Pick<ShoppingView, 'aisles' | 'inBasket'>): BasketGroup[] {
	const groups = new Map<string, BasketGroup>();
	const add = (item: ShoppingItem, hasMissing: boolean) => {
		for (const { supermarket, quantities } of item.inBasket) {
			const group = groups.get(supermarket) ?? { supermarket, items: [] };
			groups.set(supermarket, group);
			const notes = itemNotes({ ...item, quantities, optionalQuantities: [] });
			group.items.push({ item, notes: hasMissing ? [...notes, 'The rest is left to buy'] : notes, hasMissing });
		}
	};
	for (const item of view.inBasket) add(item, false);
	const inAisles = view.aisles.flatMap((aisle) => aisle.items);
	for (const item of inAisles) add(item, true);
	return groups
		.values()
		.toArray()
		.toSorted((a, b) => a.supermarket.localeCompare(b.supermarket));
}

// Null if the servings field next to the amount shows the same.
export function amountHint({ countOf, count, text }: ListedAmount): string | null {
	const isInField = countOf === 'servings' && count !== null && text === servingsLabel(count);
	return text === '' || isInField ? null : text;
}

export function countQuantity(countOf: ListedAmount['countOf'], count: number): string {
	const amount = servingsAmount(count);
	return quantityToCooklang(countOf === 'times' ? { ...amount, unit: null } : amount);
}

export function menuHint(quantity: Quantity | null): string {
	const amount = quantityText(quantity);
	if (!amount) return 'Week menu';
	return quantity?.unit?.trim() ? `Week menu · ${amount}` : `Week menu × ${amount}`;
}

export function menuWeek(path: string): string | null {
	const { week } = groupsOf(/(?:^|\/)(?<week>\d{4}-W\d{2})\.menu$/v.exec(path));
	return week && isPlanWeek(week) ? week : null;
}

export function aisleOptions(categories: string[], groups: AisleGroup[]): string[] {
	const seen = new Set<string>();
	const options: string[] = [];
	const add = (name: string) => {
		const key = normalizeName(name);
		if (!key || name === OTHER_AISLE || seen.has(key)) return;
		seen.add(key);
		options.push(name.trim());
	};
	for (const name of categories) add(name);
	for (const group of groups) add(group.name);
	return options;
}

export function aisleOf(groups: AisleGroup[], key: string): string | null {
	const group = groups.find((g) => g.items.some((item) => item.key === key));
	return group && group.name !== OTHER_AISLE ? group.name : null;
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
		// eslint-disable-next-line @typescript-eslint/no-floating-promises -- run() passes every refresh failure to options.onError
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

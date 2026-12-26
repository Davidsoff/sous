import { parse as parseToml } from 'smol-toml';
import { normalizeName } from './aisle';
import { calendarDate, DAY_MS } from './calendar';
import { groupsOf } from './defined';
import { firstNumber, parseQuantity, quantityToCooklang } from './quantity';
import type { Quantity } from './types';
import { amountInBase, unitKey } from './units';

export interface PantryItem {
	name: string;
	section: string;
	quantity: Quantity | null;
	low: Quantity | null;
	expire: string | null;
	bought: string | null;
}

export function displayName(key: string): string {
	return key.replaceAll('_', ' ');
}

export function itemKey(name: string): string {
	return name.trim().replaceAll(/\s+/gv, '_');
}

function asString(value: unknown): string | null {
	switch (typeof value) {
		case 'undefined': {
			return null;
		}
		case 'object': {
			// A TOML date, array or table; TOML has no null.
			return value instanceof Date ? value.toISOString().slice(0, 10) : JSON.stringify(value);
		}
		default: {
			return String(value);
		}
	}
}

export function parsePantry(text: string): PantryItem[] {
	const data = parseToml(text) as Record<string, unknown>;
	const items: PantryItem[] = [];
	for (const [section, entries] of Object.entries(data)) {
		if (!entries || typeof entries !== 'object' || Array.isArray(entries)) continue;
		for (const [key, value] of Object.entries(entries as Record<string, unknown>)) {
			const name = displayName(key);
			if (typeof value === 'string') {
				items.push({ name, section, quantity: parseQuantity(value), low: null, expire: null, bought: null });
			} else if (value && typeof value === 'object') {
				const { quantity, low, expire, bought } = value as Record<string, unknown>;
				items.push({
					name,
					section,
					quantity: parseQuantity(asString(quantity)),
					low: parseQuantity(asString(low)),
					expire: asString(expire),
					bought: asString(bought)
				});
			}
		}
	}
	return items;
}

function tomlKey(key: string): string {
	return /^[\w\-]+$/v.test(key) ? key : JSON.stringify(key);
}

// CookCLI's layout: one table per section, inline tables for detailed items.
export function serializePantry(items: PantryItem[]): string {
	const sections = new Map<string, string[]>();
	for (const item of items) {
		const lines = sections.get(item.section) ?? [];
		sections.set(item.section, lines);
		const quantity = quantityToCooklang(item.quantity);
		const key = tomlKey(itemKey(item.name));
		if (quantity && !item.low && !item.expire && !item.bought) {
			lines.push(`${key} = ${JSON.stringify(quantity)}`);
			continue;
		}
		const fields: [string, string | null][] = [
			['bought', item.bought],
			['expire', item.expire],
			['quantity', quantity || null],
			['low', item.low ? quantityToCooklang(item.low) : null]
		];
		const inline = fields
			.filter((field): field is [string, string] => field[1] !== null)
			.map(([name, value]) => `${name} = ${JSON.stringify(value)}`)
			.join(', ');
		lines.push(`${key} = { ${inline} }`);
	}
	return [...sections].map(([section, lines]) => `[${tomlKey(section)}]\n${lines.join('\n')}\n`).join('\n');
}

// Two pantry items with the same ID are the same item. An ingredient can have one item in each storage place.
export function pantryItemId(item: Pick<PantryItem, 'name' | 'section'>): string {
	return `${item.section.trim()}\n${normalizeName(item.name)}`;
}

// The pantry items of an ingredient in all storage places. `names` has the common name and the synonyms.
export function pantryItemsOf(items: PantryItem[], names: string[]): PantryItem[] {
	const keys = new Set(names.map((name) => normalizeName(name)));
	return items.filter((item) => keys.has(normalizeName(item.name)));
}

function comparable(quantity: Quantity | null): { amount: number; key: string } | null {
	if (!quantity) return null;
	const amount = firstNumber(quantity.value);
	return amount === null ? null : { amount: amountInBase(amount, quantity.unit), key: unitKey(quantity.unit) };
}

export function isDepleted(item: PantryItem): boolean {
	const have = comparable(item.quantity);
	if (have && have.amount <= 0) return true;
	const low = comparable(item.low);
	return have !== null && low !== null && have.key === low.key && have.amount <= low.amount;
}

// `DD.MM.YYYY` (the CookCLI convention) and ISO `YYYY-MM-DD`.
export function parsePantryDate(text: string | null): Date | null {
	if (!text) return null;
	const trimmed = text.trim();
	const dotted = /^(?<day>\d{1,2})\.(?<month>\d{1,2})\.(?<year>\d{4})$/v.exec(trimmed);
	if (dotted?.groups) {
		const { day, month, year } = dotted.groups;
		return calendarDate(Number(year), Number(month), Number(day));
	}
	const { year, month, day } = groupsOf(/^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})/v.exec(trimmed));
	// Without a match, Number(undefined) is NaN and calendarDate gives null.
	return calendarDate(Number(year), Number(month), Number(day));
}

export function formatPantryDate(date: Date): string {
	const dd = String(date.getUTCDate()).padStart(2, '0');
	const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
	return `${dd}.${mm}.${String(date.getUTCFullYear())}`;
}

export function daysUntilExpiry(item: PantryItem, today: Date): number | null {
	const expire = parsePantryDate(item.expire);
	if (!expire) return null;
	const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
	return Math.round((expire.getTime() - start) / DAY_MS);
}

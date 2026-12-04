import { parse as parseToml } from 'smol-toml';
import { normalizeName } from './aisle';
import { firstNumber, parseQuantity, quantityToCooklang } from './quantity';
import type { Quantity } from './types';
import { findUnit, toBase } from './units';

export interface PantryItem {
	name: string;
	section: string;
	quantity: Quantity | null;
	low: Quantity | null;
	expire: string | null;
	bought: string | null;
}

export function displayName(key: string): string {
	return key.replace(/_/g, ' ');
}

export function itemKey(name: string): string {
	return name.trim().replace(/\s+/g, '_');
}

function asString(value: unknown): string | null {
	if (value === undefined || value === null) return null;
	if (value instanceof Date) return value.toISOString().slice(0, 10);
	return String(value);
}

export function parsePantry(text: string): PantryItem[] {
	if (!text.trim()) return [];
	const data = parseToml(text) as Record<string, unknown>;
	const items: PantryItem[] = [];
	for (const [section, entries] of Object.entries(data)) {
		if (!entries || typeof entries !== 'object' || Array.isArray(entries)) continue;
		for (const [key, value] of Object.entries(entries as Record<string, unknown>)) {
			const name = displayName(key);
			if (typeof value === 'string') {
				items.push({ name, section, quantity: parseQuantity(value), low: null, expire: null, bought: null });
			} else if (value && typeof value === 'object') {
				const v = value as Record<string, unknown>;
				items.push({
					name,
					section,
					quantity: parseQuantity(asString(v.quantity)),
					low: parseQuantity(asString(v.low)),
					expire: asString(v.expire),
					bought: asString(v.bought)
				});
			}
		}
	}
	return items;
}

function tomlKey(key: string): string {
	return /^[A-Za-z0-9_-]+$/.test(key) ? key : JSON.stringify(key);
}

/** Writes CookCLI's layout: one table per section, inline tables for detailed items. */
export function serializePantry(items: PantryItem[]): string {
	const sections = new Map<string, string[]>();
	for (const item of items) {
		const lines = sections.get(item.section) ?? [];
		sections.set(item.section, lines);
		const quantity = quantityToCooklang(item.quantity);
		const key = tomlKey(itemKey(item.name));
		if (!item.low && !item.expire && !item.bought && quantity) {
			lines.push(`${key} = ${JSON.stringify(quantity)}`);
			continue;
		}
		const fields: Array<[string, string | null]> = [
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
	return [...sections.entries()].map(([section, lines]) => `[${tomlKey(section)}]\n${lines.join('\n')}\n`).join('\n');
}

export function findPantryItem(items: PantryItem[], ingredient: string): PantryItem | null {
	const key = normalizeName(ingredient);
	return items.find((item) => normalizeName(item.name) === key) ?? null;
}

function comparable(quantity: Quantity | null): { amount: number; dimension: string } | null {
	if (!quantity) return null;
	const amount = firstNumber(quantity.value);
	if (amount === null) return null;
	const unit = findUnit(quantity.unit);
	if (unit) return { amount: toBase(amount, unit), dimension: unit.dimension };
	return { amount, dimension: `unit:${(quantity.unit ?? '').toLowerCase()}` };
}

/** Out of stock, or at or below its `low` threshold. */
export function isDepleted(item: PantryItem): boolean {
	const have = comparable(item.quantity);
	if (have && have.amount <= 0) return true;
	const low = comparable(item.low);
	if (!have || !low || have.dimension !== low.dimension) return false;
	return have.amount <= low.amount;
}

/** Reads `DD.MM.YYYY` (the CookCLI convention) and ISO `YYYY-MM-DD`. */
export function parsePantryDate(text: string | null): Date | null {
	if (!text) return null;
	const dotted = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text.trim());
	if (dotted) return new Date(Date.UTC(Number(dotted[3]), Number(dotted[2]) - 1, Number(dotted[1])));
	const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text.trim());
	if (iso) return new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
	return null;
}

export function formatPantryDate(date: Date): string {
	const dd = String(date.getUTCDate()).padStart(2, '0');
	const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
	return `${dd}.${mm}.${date.getUTCFullYear()}`;
}

export function daysUntilExpiry(item: PantryItem, today: Date): number | null {
	const expire = parsePantryDate(item.expire);
	if (!expire) return null;
	const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
	return Math.round((expire.getTime() - start) / 86_400_000);
}

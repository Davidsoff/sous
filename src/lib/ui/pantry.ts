import { normalizeName } from '../cooklang/aisle';
import { amountText } from '../cooklang/ingredient-line';
import { daysUntilExpiry, formatPantryDate, isDepleted, parsePantryDate, type PantryItem } from '../cooklang/pantry';
import { parseValue, quantityToCooklang, quantityText } from '../cooklang/quantity';

export const EXPIRING_DAYS = 3;

export interface PantryBadge {
	tone: 'danger' | 'warning';
	text: string;
}

export interface PantrySection {
	name: string;
	items: PantryItem[];
}

export interface PantryForm {
	name: string;
	section: string;
	quantity: string;
	low: string;
	expire: string | null;
	bought: string | null;
}

export interface PantryItemBody {
	name: string;
	section: string;
	quantity: string | null;
	low: string | null;
	expire: string | null;
	bought: string | null;
}

export function itemId(item: { name: string; section: string }): string {
	return `${item.section.trim()}\n${normalizeName(item.name)}`;
}

export function sectionNames(items: PantryItem[]): string[] {
	return [...new Set(items.map((item) => item.section))];
}

export function groupPantry(items: PantryItem[], filter: string): PantrySection[] {
	const query = filter.trim().toLowerCase();
	const sections = new Map<string, PantryItem[]>();
	for (const item of items) {
		const sectionMatches = item.section.toLowerCase().includes(query);
		if (query && !sectionMatches && !item.name.toLowerCase().includes(query)) continue;
		const list = sections.get(item.section) ?? [];
		list.push(item);
		sections.set(item.section, list);
	}
	return [...sections.entries()].map(([name, list]) => ({ name, items: list }));
}

export function expiryBadge(days: number | null): PantryBadge | null {
	if (days === null || days > EXPIRING_DAYS) return null;
	if (days < 0) return { tone: 'danger', text: 'Expired' };
	if (days === 0) return { tone: 'warning', text: 'Expires today' };
	if (days === 1) return { tone: 'warning', text: 'Expires tomorrow' };
	return { tone: 'warning', text: `Expires in ${days} days` };
}

export function pantryBadges(item: PantryItem, today: Date): PantryBadge[] {
	const badges: PantryBadge[] = [];
	const expiry = expiryBadge(daysUntilExpiry(item, today));
	if (expiry) badges.push(expiry);
	if (isDepleted(item)) badges.push({ tone: 'warning', text: 'Running low' });
	return badges;
}

const DISPLAY_DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function displayDate(text: string | null): string | null {
	if (!text) return null;
	const date = parsePantryDate(text);
	return date ? DISPLAY_DATE.format(date) : text;
}

export function pantryDetails(item: PantryItem): string[] {
	const details: string[] = [];
	if (item.low) details.push(`Low at ${quantityText(item.low)}`);
	const expire = displayDate(item.expire);
	if (expire) details.push(`Expires ${expire}`);
	const bought = displayDate(item.bought);
	if (bought) details.push(`Bought ${bought}`);
	return details;
}

export function isoDate(text: string | null): string | null {
	const date = parsePantryDate(text);
	return date ? date.toISOString().slice(0, 10) : null;
}

export function pantryDate(iso: string | null): string | null {
	const date = parsePantryDate(iso);
	return date ? formatPantryDate(date) : null;
}

export function pantryForm(item: PantryItem | null, section = ''): PantryForm {
	if (!item) return { name: '', section, quantity: '', low: '', expire: null, bought: null };
	return {
		name: item.name,
		section: item.section,
		quantity: amountText(item.quantity),
		low: amountText(item.low),
		expire: isoDate(item.expire),
		bought: isoDate(item.bought)
	};
}

const AMOUNT_RE = /^(\d[\d.,/\s–—-]*?)\s*([^\d.,/\s–—-].*)?$/;

export function typedAmount(text: string): string | null {
	const trimmed = text.replace(/\s+/g, ' ').trim();
	if (!trimmed) return null;
	const match = AMOUNT_RE.exec(trimmed);
	const value = match ? parseValue(match[1]) : null;
	if (!match || !value || value.kind === 'text') return trimmed;
	return quantityToCooklang({ value, unit: match[2]?.replace(/[%@#~]/g, '').trim() || null, scalable: true });
}

export function pantryBody(form: PantryForm): PantryItemBody {
	return {
		name: form.name.trim(),
		section: form.section.trim(),
		quantity: typedAmount(form.quantity),
		low: typedAmount(form.low),
		expire: pantryDate(form.expire),
		bought: pantryDate(form.bought)
	};
}

export function formProblem(form: PantryForm): string | null {
	if (!form.name.trim()) return 'Name the item.';
	if (!form.section.trim()) return 'Pick a section or type a new one.';
	if (/[{}\n]/.test(form.quantity + form.low)) return 'Amounts can’t contain { or }.';
	return null;
}

export function actionLabel(item: PantryItem, items: PantryItem[]): string {
	const twins = items.filter((other) => normalizeName(other.name) === normalizeName(item.name));
	return twins.length > 1 ? `Actions for ${item.name} in ${item.section}` : `Actions for ${item.name}`;
}

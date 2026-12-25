import { normalizeName } from '../cooklang/aisle';
import { amountText, parseAmountText } from '../cooklang/ingredient-line';
import { toIsoDate } from '../cooklang/calendar';
import { daysUntilExpiry, formatPantryDate, isDepleted, parsePantryDate, type PantryItem } from '../cooklang/pantry';
import { quantityToCooklang, quantityText } from '../cooklang/quantity';

export const EXPIRING_DAYS = 3;
const LABEL_DAYS = 7;

export interface PantryWarning {
	tone: 'error' | 'warning';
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
		const isSectionMatches = item.section.toLowerCase().includes(query);
		if (query && !isSectionMatches && !item.name.toLowerCase().includes(query)) continue;
		const list = sections.get(item.section) ?? [];
		list.push(item);
		sections.set(item.section, list);
	}
	return [...sections].map(([name, list]) => ({ name, items: list }));
}

export function expiryWarning(days: number | null): PantryWarning | null {
	if (days === null || days > EXPIRING_DAYS) return null;
	if (days < 0) return { tone: 'error', text: 'Expired' };
	if (days === 0) return { tone: 'warning', text: 'Expires today' };
	if (days === 1) return { tone: 'warning', text: 'Expires tomorrow' };
	return { tone: 'warning', text: `Expires in ${String(days)} days` };
}

export function pantryWarnings(item: PantryItem, today: Date): PantryWarning[] {
	const warnings: PantryWarning[] = [];
	const expiry = expiryWarning(daysUntilExpiry(item, today));
	if (expiry) warnings.push(expiry);
	if (isDepleted(item)) warnings.push({ tone: 'warning', text: 'Running low' });
	return warnings;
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

function isoDate(text: string | null): string | null {
	const date = parsePantryDate(text);
	return date ? toIsoDate(date) : null;
}

// An item that expired has no day label: a day color in the past would look like a day in the coming week.
export function useByDate(item: PantryItem, today: Date): string | null {
	const days = daysUntilExpiry(item, today);
	return days !== null && days >= 0 && days < LABEL_DAYS ? isoDate(item.expire) : null;
}

function pantryDate(iso: string | null): string | null {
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

function typedAmount(text: string): string | null {
	const quantity = parseAmountText(text);
	return quantity && quantityToCooklang(quantity);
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
	if (/[\n\{\}]/v.test(form.quantity + form.low)) return 'Amounts can’t contain { or }.';
	return null;
}

export function actionLabel(item: PantryItem, items: PantryItem[]): string {
	const twins = items.filter((other) => normalizeName(other.name) === normalizeName(item.name));
	return twins.length > 1 ? `Actions for ${item.name} in ${item.section}` : `Actions for ${item.name}`;
}

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { parseQuantity, quantityToCooklang } from './quantity';
import type { Quantity } from './types';

export type MenuEntry =
	| { kind: 'recipe'; path: string; quantity: Quantity | null }
	| { kind: 'ingredient'; name: string; quantity: Quantity | null };

export interface MenuMeal {
	label: string | null;
	entries: MenuEntry[];
}

export interface MenuDay {
	name: string | null;
	date: string | null;
	meals: MenuMeal[];
}

export interface Menu {
	meta: Record<string, unknown>;
	days: MenuDay[];
}

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function splitFrontMatter(text: string): { meta: Record<string, unknown>; body: string } {
	const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
	if (!match) return { meta: {}, body: text };
	let meta: unknown;
	try {
		meta = parseYaml(match[1]);
	} catch {
		meta = {};
	}
	const isObject = meta !== null && typeof meta === 'object' && !Array.isArray(meta);
	return {
		meta: isObject ? (meta as Record<string, unknown>) : {},
		body: text.slice(match[0].length)
	};
}

export function joinFrontMatter(meta: Record<string, unknown>, body: string): string {
	const keys = Object.keys(meta).filter((key) => meta[key] !== undefined && meta[key] !== null && meta[key] !== '');
	if (keys.length === 0) return body;
	const clean = Object.fromEntries(keys.map((key) => [key, meta[key]]));
	return `---\n${stringifyYaml(clean).trimEnd()}\n---\n\n${body.replace(/^\n+/, '')}`;
}

export function stripComments(text: string): string {
	return text.replace(/\[-[\s\S]*?-\]/g, '').replace(/--.*$/gm, '');
}

const COMPONENT = /@(\?)?(?:([^@#~{}\n]+?)\{([^}]*)\}|([^\s@#~{}]+))/gu;

export function parseComponents(text: string): MenuEntry[] {
	const entries: MenuEntry[] = [];
	for (const match of text.matchAll(COMPONENT)) {
		const rawName = (match[2] ?? match[4] ?? '').trim().replace(/[.,;:!?)]+$/, '');
		if (!rawName) continue;
		const quantity = match[3] === undefined ? null : parseQuantity(match[3]);
		if (rawName.startsWith('./')) {
			entries.push({ kind: 'recipe', path: rawName.slice(2), quantity });
		} else {
			entries.push({ kind: 'ingredient', name: rawName, quantity });
		}
	}
	return entries;
}

export const MAX_MEAL_LABEL = 100;
const LABEL = new RegExp(`^\\s*-?\\s*([^@\\n:]{1,${MAX_MEAL_LABEL}}):`);

// The same rules keep a label intact through serializeMenu() and parseMenu().
export function mealLabelProblem(label: string | null): string | null {
	if (label === null) return null;
	const name = label.trim();
	if (name.length > MAX_MEAL_LABEL) return `The meal name is longer than ${MAX_MEAL_LABEL} characters.`;
	if (/[\u0000-\u001f\u007f]/.test(name)) return 'The meal name must be one line of text.';
	if (/[@:]/.test(name)) return 'The meal name cannot contain @ or :.';
	if (/^[=-]/.test(name)) return 'The meal name cannot start with = or -.';
	if (/--|\[-|-\]/.test(name)) return 'The meal name cannot contain --, [- or -].';
	return null;
}

function parseMeal(paragraph: string): MenuMeal | null {
	const label = LABEL.exec(paragraph);
	const rest = label ? paragraph.slice(label[0].length) : paragraph;
	const entries = parseComponents(rest);
	if (entries.length === 0 && !label) return null;
	return { label: label ? label[1].trim() : null, entries };
}

export function parseSectionHeader(line: string): { name: string | null; date: string | null } | null {
	const match = /^\s*=+\s*(.*?)\s*=*\s*$/.exec(line);
	if (!match) return null;
	const name = match[1];
	const date = /\b(\d{4}-\d{2}-\d{2})\b/.exec(name);
	const plain = name.replace(/\(?\s*\d{4}-\d{2}-\d{2}\s*\)?/, '').trim();
	return { name: plain || null, date: date ? date[1] : null };
}

// Sections are days, each paragraph is a meal of recipe references.
export function parseMenu(text: string): Menu {
	const { meta, body } = splitFrontMatter(text);
	const days: MenuDay[] = [];
	let day: MenuDay | null = null;
	let paragraph: string[] = [];

	const flush = () => {
		if (paragraph.length === 0) return;
		const meal = parseMeal(paragraph.join('\n'));
		paragraph = [];
		if (!meal) return;
		if (!day) {
			day = { name: null, date: null, meals: [] };
			days.push(day);
		}
		day.meals.push(meal);
	};

	for (const line of stripComments(body).split(/\r?\n/)) {
		const header = parseSectionHeader(line);
		if (header) {
			flush();
			day = { ...header, meals: [] };
			days.push(day);
		} else if (line.trim() === '') {
			flush();
		} else {
			paragraph.push(line.replace(/\\\s*$/, ''));
		}
	}
	flush();
	return { meta, days };
}

function entryToCooklang(entry: MenuEntry): string {
	const quantity = quantityToCooklang(entry.quantity);
	const name = entry.kind === 'recipe' ? `./${entry.path}` : entry.name;
	return `@${name}{${quantity}}`;
}

export function serializeMenu(menu: Menu): string {
	const blocks: string[] = [];
	for (const day of menu.days) {
		const title = [day.name, day.date ? `(${day.date})` : null].filter(Boolean).join(' ');
		if (title) blocks.push(`== ${title} ==`);
		for (const meal of day.meals) {
			const entries = meal.entries.map(entryToCooklang).join(', ');
			blocks.push(meal.label ? `${meal.label}: ${entries}`.trimEnd() : entries);
		}
	}
	return joinFrontMatter(menu.meta, blocks.join('\n\n') + '\n');
}

export function parseIsoDate(date: string): Date {
	const [y, m, d] = date.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d));
}

export function toIsoDate(date: Date): string {
	return date.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
	const d = parseIsoDate(date);
	d.setUTCDate(d.getUTCDate() + days);
	return toIsoDate(d);
}

export function weekdayName(date: string): string {
	return WEEKDAYS[(parseIsoDate(date).getUTCDay() + 6) % 7];
}

export function isoWeek(date: string): string {
	const d = parseIsoDate(date);
	const weekday = (d.getUTCDay() + 6) % 7;
	d.setUTCDate(d.getUTCDate() - weekday + 3);
	const year = d.getUTCFullYear();
	const firstThursday = new Date(Date.UTC(year, 0, 4));
	const firstWeekday = (firstThursday.getUTCDay() + 6) % 7;
	firstThursday.setUTCDate(firstThursday.getUTCDate() - firstWeekday + 3);
	const week = 1 + Math.round((d.getTime() - firstThursday.getTime()) / (7 * 86_400_000));
	return `${year}-W${String(week).padStart(2, '0')}`;
}

export function weekStart(week: string): string {
	const match = /^(\d{4})-W(\d{2})$/.exec(week);
	if (!match) throw new Error(`Invalid week: ${week}`);
	const jan4 = new Date(Date.UTC(Number(match[1]), 0, 4));
	const monday = addDays(toIsoDate(jan4), -((jan4.getUTCDay() + 6) % 7));
	return addDays(monday, (Number(match[2]) - 1) * 7);
}

export function weekDates(week: string): string[] {
	const start = weekStart(week);
	return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

function sameLabel(a: string | null, b: string | null): boolean {
	return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
}

export function addToMenu(menu: Menu, date: string, label: string | null, entry: MenuEntry): Menu {
	const days = menu.days.map((d) => ({ ...d, meals: d.meals.map((m) => ({ ...m, entries: [...m.entries] })) }));
	let day = days.find((d) => d.date === date);
	if (!day) {
		day = { name: weekdayName(date), date, meals: [] };
		const after = days.findIndex((d) => d.date !== null && d.date > date);
		days.splice(after === -1 ? days.length : after, 0, day);
	}
	const meal = day.meals.find((m) => sameLabel(m.label, label));
	if (meal) {
		meal.entries.push(entry);
	} else {
		day.meals.push({ label, entries: [entry] });
	}
	return { ...menu, days };
}

export function removeFromMenu(menu: Menu, date: string, mealIndex: number, entryIndex: number): Menu {
	const days = menu.days
		.map((d) => {
			if (d.date !== date) return d;
			const meals = d.meals
				.map((m, i) => (i === mealIndex ? { ...m, entries: m.entries.filter((_, j) => j !== entryIndex) } : m))
				.filter((m) => m.entries.length > 0);
			return { ...d, meals };
		})
		.filter((d) => d.meals.length > 0);
	return { ...menu, days };
}

export function menuRecipes(menu: Menu): Array<{ path: string; quantity: Quantity | null }> {
	return menu.days.flatMap((day) =>
		day.meals.flatMap((meal) =>
			meal.entries.flatMap((entry) => (entry.kind === 'recipe' ? [{ path: entry.path, quantity: entry.quantity }] : []))
		)
	);
}

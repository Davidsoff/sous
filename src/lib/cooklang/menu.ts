import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { weekdayName } from './calendar';
import { defined, groupsOf } from './defined';
import { parseQuantity, quantityToCooklang } from './quantity';
import { trimEndWhile } from './text';
import type { Quantity } from './types';

export type MenuEntry =
	{ kind: 'recipe'; path: string; quantity: Quantity | null } | { kind: 'ingredient'; name: string; quantity: Quantity | null };

interface MenuMeal {
	label: string | null;
	entries: MenuEntry[];
}

interface MenuDay {
	name: string | null;
	date: string | null;
	meals: MenuMeal[];
}

export interface Menu {
	meta: Record<string, unknown>;
	days: MenuDay[];
}

interface FrontMatter {
	meta: Record<string, unknown>;
	body: string;
	// Why `meta` does not hold the front matter. A write would then lose it.
	problem: string | null;
}

// The first line of a YAML error ends with a colon, because the next lines show the text of the file.
function yamlProblem(error: unknown): string {
	const [line] = (error as Error).message.split('\n', 1) as [string];
	return line.replace(/:$/v, '');
}

export function splitFrontMatter(text: string): FrontMatter {
	const match = /^---[\t ]*\r?\n(?<yaml>[\s\S]*?)\r?\n---[\t ]*(?:\r?\n|$)/v.exec(text);
	if (!match?.groups) return { meta: {}, body: text, problem: null };
	const { yaml } = match.groups;
	const body = text.slice(match[0].length);
	let parsed: unknown;
	try {
		// The empty line stands for the `---` line, so an error gives the line in the file.
		parsed = parseYaml(`\n${defined(yaml)}`);
	} catch (error) {
		return { meta: {}, body, problem: yamlProblem(error) };
	}
	const meta = parsed ?? {};
	return typeof meta === 'object' && !Array.isArray(meta)
		? { meta: meta as Record<string, unknown>, body, problem: null }
		: { meta: {}, body, problem: 'it must have keys with values' };
}

export function joinFrontMatter(meta: Record<string, unknown>, body: string): string {
	const entries = Object.entries(meta).filter(([, value]) => ![undefined, null, ''].includes(value as string | null | undefined));
	if (entries.length === 0) return body;
	const clean = Object.fromEntries(entries);
	return `---\n${stringifyYaml(clean).trimEnd()}\n---\n\n${body.replace(/^\n+/v, '')}`;
}

export function stripComments(text: string): string {
	return removeBlockComments(text).replaceAll(/--.*/gv, '');
}

function removeBlockComments(text: string): string {
	let result = '';
	let from = 0;
	for (let open = text.indexOf('[-'); open !== -1; open = text.indexOf('[-', from)) {
		const close = text.indexOf('-]', open + 2);
		if (close === -1) break;
		result += text.slice(from, open);
		from = close + 2;
	}
	return result + text.slice(from);
}

const COMPONENT = /@\??(?:(?<braced>[^\n#@\{\}~]+)\{(?<amount>[^\}]*)\}|(?<bare>[^\s#@\{\}~]+))/gv;

export function parseComponents(text: string): MenuEntry[] {
	const entries: MenuEntry[] = [];
	for (const match of text.matchAll(COMPONENT)) {
		const { braced, amount, bare } = groupsOf(match);
		const rawName = trimEndWhile(defined(braced ?? bare).trim(), /[!\),.:;?]/v);
		if (!rawName) continue;
		const quantity = parseQuantity(amount);
		entries.push(
			rawName.startsWith('./') ? { kind: 'recipe', path: rawName.slice(2), quantity } : { kind: 'ingredient', name: rawName, quantity }
		);
	}
	return entries;
}

export const MAX_MEAL_LABEL = 100;

// Same result as /^\s*-?\s*([^@\n:]{1,100}):/ in linear time. The regex takes the label that starts last,
// and the label always ends at the first colon.
function mealLabel(paragraph: string): string | null {
	const afterSpace = paragraph.length - paragraph.trimStart().length;
	const afterDash =
		paragraph.charAt(afterSpace) === '-' ? paragraph.length - paragraph.slice(afterSpace + 1).trimStart().length : afterSpace;
	const colon = paragraph.indexOf(':');
	const start = Math.min(afterDash, colon - 1);
	const label = paragraph.slice(start, colon);
	// Without a colon, start is negative.
	const isLabel = start >= 0 && label.length <= MAX_MEAL_LABEL && !/[\n@]/v.test(label);
	return isLabel ? label.trim() : null;
}

// The same rules keep a label intact through serializeMenu() and parseMenu().
export function mealLabelProblem(label: string | null): string | null {
	if (label === null) return null;
	const name = label.trim();
	if (name.length > MAX_MEAL_LABEL) return `The meal name is longer than ${String(MAX_MEAL_LABEL)} characters.`;
	if (/[\p{Cc}&&\p{ASCII}]/v.test(name)) return 'The meal name must be one line of text.';
	if (/[:@]/v.test(name)) return 'The meal name cannot contain @ or :.';
	if (/^[\-=]/v.test(name)) return 'The meal name cannot start with = or -.';
	if (/--|\[-|-\]/v.test(name)) return 'The meal name cannot contain --, [- or -].';
	return null;
}

function parseMeal(paragraph: string): MenuMeal | null {
	const label = mealLabel(paragraph);
	// A label cannot contain @, so it adds no components.
	const entries = parseComponents(paragraph);
	return label === null && entries.length === 0 ? null : { label, entries };
}

// `.` in a regex does not match these characters.
const LINE_BREAK = /[\n\r\u{2028}\u{2029}]/v;

// Same result as name.replace(/\(?\s*\d{4}-\d{2}-\d{2}\s*\)?/, '') in linear time.
function withoutDate(name: string): string {
	const found = /\d{4}-\d{2}-\d{2}/v.exec(name);
	if (!found) return name;
	const before = name.slice(0, found.index).trimEnd();
	const after = name.slice(found.index + found[0].length).trimStart();
	return before.replace(/\($/v, '') + after.replace(/^\)/v, '');
}

export function parseSectionHeader(line: string): { name: string | null; date: string | null } | null {
	// Same result as /^\s*=+\s*(.*?)\s*(?:=+\s*)?$/ in linear time.
	const header = line.trimStart();
	const name = trimEndWhile(header.trimEnd(), /=/v).trimEnd().replace(/^=+/v, '').trimStart();
	if (!header.startsWith('=') || LINE_BREAK.test(name)) return null;
	const { date } = groupsOf(/\b(?<date>\d{4}-\d{2}-\d{2})\b/v.exec(name));
	return { name: withoutDate(name).trim() || null, date: date ?? null };
}

// Sections are days, each paragraph is a meal of recipe references.
export function parseMenu(text: string): Menu {
	const { meta, body } = splitFrontMatter(text);
	const days: MenuDay[] = [];
	let day: MenuDay | null = null;
	let paragraph: string[] = [];

	const flush = () => {
		const meal = parseMeal(paragraph.join('\n'));
		paragraph = [];
		if (!meal) return;
		if (!day) {
			day = { name: null, date: null, meals: [] };
			days.push(day);
		}
		day.meals.push(meal);
	};

	for (const line of stripComments(body).split(/\r?\n/v)) {
		const header = parseSectionHeader(line);
		if (header) {
			flush();
			day = { ...header, meals: [] };
			days.push(day);
		} else if (line.trim() === '') {
			flush();
		} else {
			paragraph.push(line.replace(/\\\s*$/v, ''));
		}
	}
	flush();
	return { meta, days };
}

export function entryToCooklang(entry: MenuEntry): string {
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
			const entries = meal.entries.map((entry) => entryToCooklang(entry)).join(', ');
			blocks.push(meal.label ? `${meal.label}: ${entries}`.trimEnd() : entries);
		}
	}
	return joinFrontMatter(menu.meta, blocks.join('\n\n') + '\n');
}

function isSameLabel(a: string | null, b: string | null): boolean {
	return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
}

export function addToMenu(menu: Menu, date: string, label: string | null, entry: MenuEntry): Menu {
	const days = menu.days.map((d) => ({ ...d, meals: d.meals.map((m) => ({ ...m, entries: [...m.entries] })) }));
	let day = days.find((d) => d.date === date);
	if (!day) {
		day = { name: weekdayName(date), date, meals: [] };
		const after = days.findIndex((d) => (d.date ?? '') > date);
		days.splice(after === -1 ? days.length : after, 0, day);
	}
	const meal = day.meals.find((m) => isSameLabel(m.label, label));
	if (meal) {
		meal.entries.push(entry);
	} else {
		day.meals.push({ label, entries: [entry] });
	}
	return { ...menu, days };
}

// `entry` is an object from `menu`, not a copy: equal dishes can occur more than once.
export function removeFromMenu(menu: Menu, entry: MenuEntry): Menu {
	const days = menu.days
		.map((d) => {
			if (d.meals.every((m) => !m.entries.includes(entry))) return d;
			const meals = d.meals.map((m) => ({ ...m, entries: m.entries.filter((e) => e !== entry) })).filter((m) => m.entries.length > 0);
			return { ...d, meals };
		})
		.filter((d) => d.meals.length > 0);
	return { ...menu, days };
}

export function menuRecipes(menu: Menu): { path: string; quantity: Quantity | null }[] {
	return menu.days.flatMap((day) => {
		return day.meals.flatMap((meal) =>
			meal.entries.filter((entry) => entry.kind === 'recipe').map((entry) => ({ path: entry.path, quantity: entry.quantity }))
		);
	});
}

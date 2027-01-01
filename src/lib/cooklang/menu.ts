import { weekDates, weekdayName } from './calendar';
import { defined, groupsOf } from './defined';
import { splitFrontMatter } from './front-matter';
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

// A part of a text, from `start` up to but not including `end`.
export interface Span {
	start: number;
	end: number;
}

// A text without its comments. `offsets` gives the position in the file of each character.
interface VisibleText {
	text: string;
	offsets: number[];
}

function without({ text, offsets }: VisibleText, spans: Span[]): VisibleText {
	const starts = [0, ...spans.map(({ end }) => end)];
	const kept = starts.map((start, index) => ({ start, end: spans[index]?.start ?? text.length }));
	return {
		text: kept.map(({ start, end }) => text.slice(start, end)).join(''),
		offsets: kept.flatMap(({ start, end }) => offsets.slice(start, end))
	};
}

function blockComments(text: string): Span[] {
	const spans: Span[] = [];
	for (let start = text.indexOf('[-'); start !== -1;) {
		const close = text.indexOf('-]', start + 2);
		if (close === -1) break;
		const end = close + 2;
		spans.push({ start, end });
		start = text.indexOf('[-', end);
	}
	return spans;
}

function lineComments(text: string): Span[] {
	return Array.from(text.matchAll(/--.*/gv), (match) => ({ start: match.index, end: match.index + match[0].length }));
}

// `start` is the position of the text in the file.
function visibleText(text: string, start: number): VisibleText {
	const whole = { text, offsets: Array.from({ length: text.length }, (_, index) => start + index) };
	const lines = without(whole, blockComments(text));
	return without(lines, lineComments(lines.text));
}

export function stripComments(text: string): string {
	return visibleText(text, 0).text;
}

const COMPONENT = /@\??(?:(?<braced>[^\n#@\{\}~]+)\{(?<amount>[^\}]*)\}|(?<bare>[^\s#@\{\}~]+))/gv;

// A planned dish and its place in the text of its meal.
export interface DishPlace extends Span {
	entry: MenuEntry;
	// The text between the braces. Null for a dish without braces.
	amount: Span | null;
}

function dishesIn(text: string): DishPlace[] {
	const dishes: DishPlace[] = [];
	for (const match of text.matchAll(COMPONENT)) {
		const { braced, amount, bare } = groupsOf(match);
		const written = trimEndWhile(defined(braced ?? bare).trimEnd(), /[!\),.:;?]/v);
		const rawName = written.trimStart();
		if (!rawName) continue;
		const quantity = parseQuantity(amount);
		const { index: start } = match;
		const end = start + match[0].length;
		dishes.push({
			entry: rawName.startsWith('./')
				? { kind: 'recipe', path: rawName.slice(2), quantity }
				: { kind: 'ingredient', name: rawName, quantity },
			start,
			// The punctuation behind a name without braces is not a part of the dish.
			end: bare === undefined ? end : end - (bare.length - written.length),
			amount: amount === undefined ? null : { start: end - 1 - amount.length, end: end - 1 }
		});
	}
	return dishes;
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

// The same rules keep a label intact when Sous writes it and parseMenu() reads it.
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

// The places in a meal count from the start of the meal. The other places count from the start of the visible text.
export interface MealPlace extends Span {
	label: string | null;
	// The visible text of the meal. Spaces replace the backslashes at the line ends.
	text: string;
	dishes: DishPlace[];
}

export interface DayPlace extends Span {
	name: string | null;
	date: string | null;
	// The end of the heading. Zero for the text before the first heading.
	headingEnd: number;
	meals: MealPlace[];
}

export interface MenuPlaces {
	// The text of the file, and the position of its body.
	file: string;
	bodyStart: number;
	// The body without its comments.
	visible: VisibleText;
	days: DayPlace[];
}

function mealAt(start: number, lines: string[]): MealPlace | null {
	const text = lines.map((line) => line.replace(/\\\s*$/v, (end) => ' '.repeat(end.length))).join('\n');
	const label = mealLabel(text);
	// A label cannot contain @, so it adds no dishes.
	const dishes = dishesIn(text);
	return label === null && dishes.length === 0 ? null : { label, text, dishes, start, end: start + text.length };
}

// Gives a date to a day that a user wrote as `== Monday ==`.
function dated({ name, date }: Pick<MenuDay, 'name' | 'date'>, week: string | null): Pick<MenuDay, 'name' | 'date'> {
	if (!name || date || week === null) return { name, date };
	const found = weekDates(week).find((each) => weekdayName(each).toLowerCase() === name.toLowerCase());
	return found ? { name: weekdayName(found), date: found } : { name, date };
}

// Sections are days, each paragraph is a meal of recipe references.
export function menuPlaces(text: string, week: string | null): MenuPlaces {
	const { body } = splitFrontMatter(text);
	const bodyStart = text.length - body.length;
	const visible = visibleText(body, bodyStart);
	let day: DayPlace = { name: null, date: null, headingEnd: 0, meals: [], start: 0, end: 0 };
	const days = [day];
	let paragraph: string[] = [];
	let paragraphStart = 0;
	let position = 0;

	const flush = () => {
		const meal = mealAt(paragraphStart, paragraph);
		paragraph = [];
		if (meal) day.meals.push(meal);
	};

	for (const line of visible.text.split('\n')) {
		const header = parseSectionHeader(line);
		if (header) {
			flush();
			day.end = position;
			day = { ...dated(header, week), headingEnd: position + line.length, meals: [], start: position, end: 0 };
			days.push(day);
		} else if (line.trim() === '') {
			flush();
		} else {
			if (paragraph.length === 0) paragraphStart = position;
			paragraph.push(line);
		}
		position += line.length + 1;
	}
	flush();
	day.end = visible.text.length;
	return { file: text, bodyStart, visible, days };
}

// `week` gives a date to each day that has only the name of a weekday.
export function parseMenu(text: string, week: string | null = null): Menu {
	const days = menuPlaces(text, week)
		.days.filter(({ headingEnd, meals }) => headingEnd > 0 || meals.length > 0)
		.map(({ name, date, meals }) => {
			return {
				name,
				date,
				meals: meals.map(({ label, dishes }) => ({ label, entries: dishes.map(({ entry }) => entry) }))
			};
		});
	return { meta: splitFrontMatter(text).meta, days };
}

export function entryToCooklang(entry: MenuEntry): string {
	const quantity = quantityToCooklang(entry.quantity);
	const name = entry.kind === 'recipe' ? `./${entry.path}` : entry.name;
	return `@${name}{${quantity}}`;
}

export function menuRecipes(menu: Menu): { path: string; quantity: Quantity | null }[] {
	return menu.days.flatMap((day) => {
		return day.meals.flatMap((meal) =>
			meal.entries.filter((entry) => entry.kind === 'recipe').map((entry) => ({ path: entry.path, quantity: entry.quantity }))
		);
	});
}

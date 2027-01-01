import { weekdayName, weekTitle } from './calendar';
import { defined } from './defined';
import { DINNER_SERVINGS, DINNER_SERVINGS_BY_DAY, dinnerEntry, dinnerServings, isDinner, resolveDinner } from './dinner';
import { lineEndOf, setFrontMatterValue, splitFrontMatter } from './front-matter';
import {
	entryToCooklang,
	menuPlaces,
	type DayPlace,
	type DishPlace,
	type MealPlace,
	type MenuEntry,
	type MenuPlaces,
	type Span
} from './menu';
import { quantityToCooklang } from './quantity';

// Each edit takes the text of a week menu and gives the new text. It changes only the text that it must change.
// `week` gives a date to each day that has only the name of a weekday.

// A planned dish: its number among the dishes of its date, in the order of the file.
interface DishNumber {
	date: string;
	index: number;
}

export function emptyWeekMenu(week: string, servings: number | null): string {
	return setFrontMatterValue(`---\ntitle: ${weekTitle(week)}\n---\n\n`, [DINNER_SERVINGS], servings);
}

// Without a date this sets the week default, with a date it sets the day override. Null removes the value.
export function setServings(text: string, date: string | null, servings: number | null): string {
	return setFrontMatterValue(text, date === null ? [DINNER_SERVINGS] : [DINNER_SERVINGS_BY_DAY, date], servings);
}

interface Change extends Span {
	insert: string;
}

function changed(text: string, changes: Change[]): string {
	let result = '';
	let from = 0;
	const inOrder = changes.toSorted((a, b) => a.start - b.start);
	for (const { start, end, insert } of inOrder) {
		result += text.slice(from, start) + insert;
		from = end;
	}
	return result + text.slice(from);
}

// The place in the file directly behind the visible character before `at`. A comment at that place stays behind it.
function fileStart({ bodyStart, visible: { offsets } }: MenuPlaces, at: number): number {
	const before = offsets[at - 1];
	return before === undefined ? bodyStart : before + 1;
}

// `at` is the end of a visible line.
function nextLineStart({ file, visible: { offsets } }: MenuPlaces, at: number): number {
	const lineBreak = offsets[at];
	return lineBreak === undefined ? file.length : lineBreak + 1;
}

function hasComment(places: MenuPlaces, { start, end }: Span): boolean {
	return (places.visible.offsets[end] ?? places.file.length) - fileStart(places, start) !== end - start;
}

// Removes visible text only, so a comment inside it stays.
function removal({ visible: { offsets } }: MenuPlaces, { start, end }: Span): Change[] {
	return offsets.slice(start, end).map((at) => ({ start: at, end: at + 1, insert: '' }));
}

function isSameLabel(a: string | null, b: string | null): boolean {
	return (a ?? '').toLowerCase() === (b ?? '').toLowerCase();
}

function labelEnd({ label, text }: MealPlace): number {
	return label === null ? 0 : text.indexOf(':') + 1;
}

// The end of the line that contains `at`, without its line break.
function lineEndAt(text: string, at: number): number {
	const lineBreak = text.indexOf('\n', at);
	const end = lineBreak === -1 ? text.length : lineBreak;
	return text.charAt(end - 1) === '\r' ? end - 1 : end;
}

// Puts a dish behind the text on the line of the last dish.
function addToMeal(places: MenuPlaces, meal: MealPlace, dish: string): string {
	const lineEnd = lineEndAt(meal.text, meal.dishes.at(-1)?.end ?? labelEnd(meal));
	const before = meal.text.slice(0, lineEnd).trimEnd();
	const at = fileStart(places, meal.start + before.length);
	return changed(places.file, [{ start: at, end: at, insert: (/[,:]$/v.test(before) ? ' ' : ', ') + dish }]);
}

// The section of a day in the file, with its heading.
function sectionOf(places: MenuPlaces, day: DayPlace): Span & { isLast: boolean } {
	const isLast = day.end === places.visible.text.length;
	return { start: fileStart(places, day.start), end: isLast ? places.file.length : fileStart(places, day.end), isLast };
}

function addMeal(places: MenuPlaces, day: DayPlace, meal: string): string {
	const { file } = places;
	const at = lineEndAt(file, file.slice(0, sectionOf(places, day).end).trimEnd().length);
	const lineEnd = lineEndOf(file);
	return changed(file, [{ start: at, end: at, insert: lineEnd + lineEnd + meal }]);
}

function addDay(places: MenuPlaces, date: string, meal: string): string {
	const { file } = places;
	const lineEnd = lineEndOf(file);
	const day = `== ${weekdayName(date)} (${date}) ==${lineEnd}${lineEnd}${meal}${lineEnd}`;
	const later = places.days.find((each) => (each.date ?? '') > date);
	if (later) {
		const at = fileStart(places, later.start);
		return changed(file, [{ start: at, end: at, insert: day + lineEnd }]);
	}
	const isLineEnd = file === '' || file.endsWith('\n');
	const isEmptyLine = file === '' || /\n\r?\n$/v.test(file);
	return file + (isLineEnd ? '' : lineEnd) + (isEmptyLine ? '' : lineEnd) + day;
}

export function addDish(text: string, week: string, { date, label }: { date: string; label: string | null }, entry: MenuEntry): string {
	const places = menuPlaces(text, week);
	const dish = entryToCooklang(entry);
	const line = label === null ? dish : `${label}: ${dish}`;
	const day = places.days.find((each) => each.date === date);
	if (!day) return addDay(places, date, line);
	const meal = day.meals.find((each) => isSameLabel(each.label, label));
	return meal ? addToMeal(places, meal, dish) : addMeal(places, day, line);
}

// The start of the empty lines before `at`. The empty lines below the front matter stay.
function emptyLinesStart({ file, bodyStart }: MenuPlaces, at: number): number {
	const before = file.slice(bodyStart, at).trimEnd();
	return before === '' ? at : file.indexOf('\n', bodyStart + before.length) + 1;
}

function removeMeal(places: MenuPlaces, day: DayPlace, meal: MealPlace, shouldKeepDay: boolean): string {
	const { file } = places;
	const start = fileStart(places, meal.start);
	const end = nextLineStart(places, meal.end);
	const section = sectionOf(places, day);
	const heading = { start: day.start, end: day.headingEnd };
	const others = file.slice(nextLineStart(places, heading.end), start) + file.slice(end, section.end);
	if (shouldKeepDay || others.trim() !== '' || hasComment(places, heading)) {
		return changed(file, [{ start: emptyLinesStart(places, start), end, insert: '' }]);
	}
	return changed(file, [{ start: section.isLast ? emptyLinesStart(places, section.start) : section.start, end: section.end, insert: '' }]);
}

// Punctuation has no meaning without the dish next to it.
function hasWords(text: string): boolean {
	return /[^\s\p{P}]/v.test(text);
}

// The dish and one comma next to it, with the spaces that then have no use. `line` is the line of the dish.
function dishAndComma(text: string, meal: MealPlace, dish: DishPlace, line: Span): Span[] {
	const after = text.slice(dish.end, line.end).trimStart();
	const isCommaAfter = after.startsWith(',');
	const rest = isCommaAfter ? after.slice(1).trimStart() : after;
	const before = meal.text.slice(0, dish.start).trimEnd();
	// A space at the end of the line can stand before a comment, so one space stays there.
	const isLineEnd = rest === '' && !/\s/v.test(text.charAt(line.end - 1));
	const span = { start: isLineEnd ? Math.max(line.start, before.length) : dish.start, end: line.end - rest.length };
	if (isCommaAfter || !before.endsWith(',')) return [span];
	const comma = before.length - 1;
	return [{ start: comma, end: comma + 1 }, span];
}

function removeFromMeal(places: MenuPlaces, meal: MealPlace, dish: DishPlace): string {
	const text = places.visible.text.slice(meal.start, meal.end);
	const inBody = ({ start, end }: Span): Span => ({ start: meal.start + start, end: meal.start + end });
	const line = { start: text.lastIndexOf('\n', dish.start) + 1, end: lineEndAt(text, dish.end) };
	const spans = dishAndComma(text, meal, dish, line);
	const { start, end } = defined(spans.at(-1));
	const others = text.slice(line.start, start) + text.slice(end, line.end);
	const changes = spans.flatMap((span) => removal(places, inBody(span)));
	const lineBreak = text.indexOf('\n', line.end);
	if (!hasWords(others) && !hasComment(places, inBody(line))) {
		const lineEnd = nextLineStart(places, lineBreak === -1 ? meal.end : meal.start + lineBreak);
		const whole = { start: fileStart(places, meal.start + line.start), end: lineEnd, insert: '' };
		return changed(places.file, [...changes.filter((change) => change.start < whole.start), whole]);
	}
	if (lineBreak !== -1 && line.start > 0 && others.trim() === '') {
		// The line has only a comment left. Without the backslash it ends the meal, as an empty line does.
		const at = fileStart(places, meal.start + start);
		return changed(places.file, [{ start: at, end: at, insert: '\\ ' }, ...changes]);
	}
	return changed(places.file, changes);
}

// Removes the meal and the day too if nothing else is left there. With `shouldKeepDay` the day stays, for a dish that comes back.
export function removeDish(text: string, week: string, { date, index }: DishNumber, shouldKeepDay = false): string {
	const places = menuPlaces(text, week);
	const dishes = places.days
		.filter((day) => day.date === date)
		.flatMap((day) => day.meals.flatMap((meal) => meal.dishes.map((dish) => ({ day, meal, dish }))));
	const { day, meal, dish } = defined(dishes[index]);
	const others = meal.text.slice(labelEnd(meal), dish.start) + meal.text.slice(dish.end);
	return hasWords(others) || hasComment(places, meal) ? removeFromMeal(places, meal, dish) : removeMeal(places, day, meal, shouldKeepDay);
}

function withAmount(places: MenuPlaces, meal: MealPlace, { amount, end }: DishPlace, quantity: string): Change[] {
	const { start, end: amountEnd } = amount ?? { start: end, end };
	const at = fileStart(places, meal.start + start);
	const insert = amount ? quantity : `{${quantity}}`;
	return [{ start: at, end: at, insert }, ...removal(places, { start: meal.start + start, end: meal.start + amountEnd })];
}

// Writes the dinner servings of the front matter on the dinner recipes of the dates.
export function applyDinnerServings(text: string, week: string, dates: string[], isScalable: (path: string) => boolean): string {
	const places = menuPlaces(text, week);
	const settings = dinnerServings(splitFrontMatter(text).meta);
	const changes = places.days.flatMap(({ date, meals }) => {
		if (date === null || !dates.includes(date)) return [];
		const servings = resolveDinner(settings, date);
		const dinners = meals.filter(({ label }) => isDinner(label));
		return dinners.flatMap((meal) => {
			return meal.dishes.flatMap((dish) => {
				const { quantity } = dinnerEntry(dish.entry, servings, isScalable);
				const amount = quantityToCooklang(quantity);
				return amount === quantityToCooklang(dish.entry.quantity) ? [] : withAmount(places, meal, dish, amount);
			});
		});
	});
	return changed(text, changes);
}

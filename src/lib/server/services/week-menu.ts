import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { isCalendarDate, isIsoWeek, isoWeek, weekDates, weekdayName, weekTitle } from '../../cooklang/calendar';
import { dayOverrideFor, dinnerEntry, dinnerServings, isDinner, resolveDinner, servingsLabel } from '../../cooklang/dinner';
import { defined } from '../../cooklang/defined';
import { splitFrontMatter } from '../../cooklang/front-matter';
import { entryToCooklang, parseMenu, type Menu, type MenuEntry } from '../../cooklang/menu';
import { addDish, applyDinnerServings, emptyWeekMenu, removeDish, setServings } from '../../cooklang/menu-edit';
import { referenceAmount } from '../../cooklang/reference-amount';
import { errorMessage } from '../errors';
import type { Author } from '../git';
import { InputError } from '../input';
import { baseName, cleanPath, folderOf, isWeekMenuFile } from '../paths';
import { StoreError, type RecipeStore } from '../store';
import { entryReferences } from './entry-ref';

// This module owns the week menu files: it reads them for the plan and the shopping list, and makes each edit.
// It reads through the store, also inside a transaction: the transaction writes each file immediately.

export function checkWeek(week: string): string {
	if (!isIsoWeek(week)) throw new InputError('"week" must be a week that exists, like 2026-W49');
	return week;
}

export function checkDate(date: string, key = 'date'): string {
	if (!isCalendarDate(date)) throw new InputError(`"${key}" must be a real date like 2026-12-04`);
	return date;
}

function weekFile(store: RecipeStore, week: string): string {
	return cleanPath(`${store.options.plansDir}/${checkWeek(week)}.menu`);
}

function weekOfFile(file: string): string | null {
	const name = baseName(file).replace(/\.menu$/v, '');
	return isIsoWeek(name) ? name : null;
}

export interface ReadMenu {
	file: string;
	menu: Menu;
	// Why Sous cannot read the front matter. The menu then has only the dishes.
	frontMatterProblem: string | null;
	// Why Sous cannot read the file. The menu is then empty.
	fileProblem: string | null;
}

// Reads a week menu, or a menu that is not of one week. Null if the file does not exist or is not a menu.
export async function readMenu(store: RecipeStore, menuPath: string): Promise<ReadMenu | null> {
	let file: string;
	try {
		file = cleanPath(menuPath);
	} catch {
		return null;
	}
	if (!isWeekMenuFile(file) || !store.dataExists(file)) return null;
	let text: string;
	try {
		text = await store.readExistingData(file);
	} catch (error) {
		return { file, menu: { meta: {}, days: [] }, frontMatterProblem: null, fileProblem: errorMessage(error) };
	}
	return { file, menu: parseMenu(text, weekOfFile(file)), frontMatterProblem: splitFrontMatter(text).problem, fileProblem: null };
}

export function readMenuOfWeek(store: RecipeStore, week: string): Promise<ReadMenu | null> {
	return readMenu(store, weekFile(store, week));
}

// The week default of the latest earlier week that has one. It skips a week menu that Sous cannot read.
async function inheritedDinnerServings(store: RecipeStore, week: string): Promise<number | null> {
	let names: string[];
	try {
		const folder = path.join(store.root, folderOf(weekFile(store, week)));
		names = await readdir(folder);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
		throw error;
	}
	const earlier = names
		.flatMap((name) => weekOfFile(name) ?? [])
		.filter((other) => other < week)
		.toSorted((a, b) => b.localeCompare(a));
	for (const other of earlier) {
		const read = await readMenuOfWeek(store, other);
		const servings = read ? dinnerServings(read.menu.meta).week : null;
		if (servings !== null) return servings;
	}
	return null;
}

// A week without a file starts with the dinner servings of the week before it.
async function textOfWeek(store: RecipeStore, week: string, file: string): Promise<string> {
	return store.dataExists(file) ? store.readExistingData(file) : emptyWeekMenu(week, await inheritedDinnerServings(store, week));
}

interface WeekText {
	file: string;
	text: string;
	menu: Menu;
	exists: boolean;
}

// The text that an edit of the week changes.
async function weekText(store: RecipeStore, week: string): Promise<WeekText> {
	const file = weekFile(store, week);
	let text: string;
	try {
		text = await textOfWeek(store, week, file);
	} catch (error) {
		throw new StoreError(`The week menu cannot be read: ${errorMessage(error)}`, 500, { cause: error });
	}
	const { problem } = splitFrontMatter(text);
	if (problem !== null) throw new StoreError(`The front matter of ${file} cannot be read: ${problem}. Fix the file in git first.`, 409);
	return { file, text, menu: parseMenu(text, week), exists: store.dataExists(file) };
}

interface WeekMenu extends Pick<WeekText, 'file' | 'menu' | 'exists'> {
	// Why Sous cannot read the week menu. The menu is then empty, and Sous refuses each edit of the week.
	problem: string | null;
}

export async function readWeekMenu(store: RecipeStore, week: string): Promise<WeekMenu> {
	const file = weekFile(store, week);
	try {
		const { menu, exists } = await weekText(store, week);
		return { file, menu, exists, problem: null };
	} catch (error) {
		return { file, menu: { meta: {}, days: [] }, exists: true, problem: errorMessage(error) };
	}
}

function servingsKnown(store: RecipeStore): (path: string) => boolean {
	const known = new Set(
		store
			.list()
			.filter((summary) => summary.servings !== null)
			.map((summary) => summary.path)
	);
	return (path) => known.has(path);
}

interface DishAt {
	label: string | null;
	entry: MenuEntry;
}

// The refs of the dishes of one date, in the order of the file. Several sections can share a date.
export function dishReferences(menu: Menu, date: string): Map<MenuEntry, string> {
	const dishes = menu.days
		.filter((day) => day.date === date)
		.flatMap((day) => day.meals)
		.flatMap(({ label, entries }) => entries.map((entry): DishAt => ({ label, entry })));
	const refs = entryReferences(dishes.map(({ label, entry }) => JSON.stringify([label, entryToCooklang(entry)])));
	// The date comes first, because Sous must find the week menu of a ref.
	return new Map(dishes.map(({ entry }, index) => [entry, `${date}.${defined(refs[index])}`]));
}

interface PlannedDish extends DishAt {
	date: string | null;
}

// The text that an edit made, and the dishes that Sous must read in it.
interface EditedMenu {
	text: string;
	dishes: PlannedDish[];
}

function plannedDishes({ days }: Menu): PlannedDish[] {
	return days.flatMap(({ date, meals }) => meals.flatMap(({ label, entries }) => entries.map((entry) => ({ date, label, entry }))));
}

// The dishes that Sous reads in the text of one entry. The name can lose the punctuation at its end.
function readBack(entry: MenuEntry): MenuEntry[] {
	return plannedDishes(parseMenu(entryToCooklang(entry))).map((dish) => dish.entry);
}

// Gives each dish a key. Equal dishes get different keys, so a lost one shows.
function dishesByKey(dishes: PlannedDish[]): Map<string, PlannedDish> {
	const byKey = new Map<string, PlannedDish>();
	for (const dish of dishes) {
		let key = JSON.stringify([dish.date, (dish.label ?? '').toLowerCase(), entryToCooklang(dish.entry)]);
		while (byKey.has(key)) key += '+';
		byKey.set(key, dish);
	}
	return byKey;
}

// Text that a user wrote by hand can change the meaning of an edit next to it, for example a "{" without a "}".
// Every edit goes through this check before Sous writes a file.
function checkedText(file: string, week: string, { text, dishes }: EditedMenu): string {
	const expected = dishesByKey(dishes);
	const read = dishesByKey(plannedDishes(parseMenu(text, week)));
	const wrong = [...expected, ...read].find(([key]) => !expected.has(key) || !read.has(key));
	if (!wrong) return text;
	throw new StoreError(
		`Sous did not change ${file}, because it could then not read the dish "${entryName(wrong[1].entry)}" correctly. Correct the text near that dish in git first. Look for a "{" without a "}", or a ":" or "=" behind a dish.`,
		409
	);
}

function checkEntry(store: RecipeStore, entry: MenuEntry): MenuEntry {
	if (entry.kind === 'recipe') {
		const path = cleanPath(entry.path);
		if (!store.exists(path)) throw new StoreError(`${path} does not exist`, 404);
		return { ...entry, path };
	}
	if (readBack(entry).length === 0) throw new InputError('Name what to add');
	return entry;
}

function entryName(entry: MenuEntry): string {
	return entry.kind === 'recipe' ? baseName(entry.path) : entry.name;
}

function notPlanned(): StoreError {
	return new StoreError('That dish is no longer planned', 404);
}

function dateOfReference(ref: string): string {
	const date = ref.slice(0, 'YYYY-MM-DD'.length);
	if (!isCalendarDate(date)) throw notPlanned();
	return date;
}

// The number of the dish among the dishes of its date.
function dishOf(menu: Menu, date: string, ref: string): { index: number; entry: MenuEntry } {
	const dishes = [...dishReferences(menu, date)];
	const index = dishes.findIndex(([, each]) => each === ref);
	const [entry] = dishes[index] ?? [];
	if (!entry) throw notPlanned();
	return { index, entry };
}

interface MealOnDate {
	date: string;
	label: string | null;
}

function withoutDish({ text, menu }: WeekText, date: string, ref: string, shouldKeepDay: boolean): EditedMenu & { entry: MenuEntry } {
	const { index, entry } = dishOf(menu, date, ref);
	return {
		entry,
		text: removeDish(text, isoWeek(date), { date, index }, shouldKeepDay),
		dishes: plannedDishes(menu).filter((dish) => dish.entry !== entry)
	};
}

// Puts the dinner servings of the front matter on the dinner recipes of the dates.
function withDinnerServings(store: RecipeStore, { text, dishes }: EditedMenu, week: string, dates: string[]): EditedMenu {
	const isScalable = servingsKnown(store);
	const settings = dinnerServings(splitFrontMatter(text).meta);
	return {
		text: applyDinnerServings(text, week, dates, isScalable),
		dishes: dishes.map((dish) => {
			const date = dates.find((each) => each === dish.date);
			if (date === undefined || !isDinner(dish.label)) return dish;
			const servings = resolveDinner(settings, date);
			return { ...dish, entry: dinnerEntry(dish.entry, servings, isScalable) };
		})
	};
}

function withEntry(store: RecipeStore, { text, dishes }: EditedMenu, { date, label }: MealOnDate, entry: MenuEntry): EditedMenu {
	const week = isoWeek(date);
	const trimmed = label?.trim() ?? '';
	const meal = { date, label: trimmed === '' ? null : trimmed };
	const withDish = (added: MenuEntry): EditedMenu => {
		return {
			text: addDish(text, week, meal, added),
			dishes: [...dishes, ...readBack(added).map((each) => ({ ...meal, entry: each }))]
		};
	};
	if (!isDinner(meal.label)) return withDish(entry);
	const given = resolveDinner(dinnerServings(splitFrontMatter(text).meta), date);
	const isScalable = servingsKnown(store);
	const recipe = entry.kind === 'recipe' ? store.list().find((each) => each.path === entry.path) : undefined;
	if (given !== null || !recipe) return withDish(dinnerEntry(entry, given, isScalable));
	const { servings } = referenceAmount(entry.quantity, recipe);
	const override = dayOverrideFor(servings, recipe.servings);
	// An amount that cannot be the day override stays on the dish, for example 2.5 servings.
	const added = withDish(servings === recipe.servings ? dinnerEntry(entry, null, isScalable) : entry);
	return override === null ? added : withDinnerServings(store, { ...added, text: setServings(added.text, date, override) }, week, [date]);
}

export async function addToPlan(store: RecipeStore, author: Author, to: MealOnDate, entry: MenuEntry): Promise<void> {
	const { date } = to;
	const week = isoWeek(checkDate(date));
	const clean = checkEntry(store, entry);
	await store.update(author, async (tx) => {
		const { file, text, menu } = await weekText(store, week);
		const edited = withEntry(store, { text, dishes: plannedDishes(menu) }, to, clean);
		await tx.write(file, checkedText(file, week, edited), `Plan ${entryName(clean)} on ${weekdayName(date)} ${date}`);
	});
}

export async function removeFromPlan(store: RecipeStore, author: Author, ref: string): Promise<void> {
	const date = dateOfReference(ref);
	const week = isoWeek(date);
	await store.update(author, async (tx) => {
		const source = await weekText(store, week);
		const edited = withoutDish(source, date, ref, false);
		const message = `Unplan ${entryName(edited.entry)} on ${weekdayName(date)} ${date}`;
		await tx.write(source.file, checkedText(source.file, week, edited), message);
	});
}

// Checks both week menus before it writes, and writes the destination before the source.
export async function moveInPlan(store: RecipeStore, author: Author, ref: string, to: MealOnDate): Promise<void> {
	const date = dateOfReference(ref);
	const week = isoWeek(date);
	const toWeek = isoWeek(checkDate(to.date));
	await store.update(author, async (tx) => {
		const source = await weekText(store, week);
		const removed = withoutDish(source, date, ref, date === to.date);
		const entry = checkEntry(store, removed.entry);
		const message = `Move ${entryName(entry)} to ${weekdayName(to.date)} ${to.date}`;
		if (week === toWeek) {
			await tx.write(source.file, checkedText(source.file, week, withEntry(store, removed, to, entry)), message);
			return;
		}
		const target = await weekText(store, toWeek);
		const added = withEntry(store, { text: target.text, dishes: plannedDishes(target.menu) }, to, entry);
		const targetText = checkedText(target.file, toWeek, added);
		const sourceText = checkedText(source.file, week, removed);
		await tx.write(target.file, targetText, message);
		await tx.write(source.file, sourceText, message);
	});
}

function dinnerMessage(week: string, date: string | null, servings: number | null): string {
	if (date === null)
		return servings === null
			? `Remove the dinner servings for ${weekTitle(week)}`
			: `Set dinner to ${servingsLabel(servings)} for ${weekTitle(week)}`;
	const day = `${weekdayName(date)} ${date}`;
	return servings === null ? `Use the week's dinner servings on ${day}` : `Set dinner to ${servingsLabel(servings)} on ${day}`;
}

// Without a date this sets the week's default; with one it overrides that day. Null removes it.
export async function setDinnerServings(
	store: RecipeStore,
	author: Author,
	week: string,
	date: string | null,
	servings: number | null
): Promise<void> {
	const dates = weekDates(checkWeek(week));
	if (date !== null && !dates.includes(checkDate(date))) throw new InputError(`${date} is not in ${weekTitle(week)}`);
	await store.update(author, async (tx) => {
		const { file, text, menu } = await weekText(store, week);
		const set = { text: setServings(text, date, servings), dishes: plannedDishes(menu) };
		const edited = withDinnerServings(store, set, week, date === null ? dates : [date]);
		await tx.write(file, checkedText(file, week, edited), dinnerMessage(week, date, servings));
	});
}

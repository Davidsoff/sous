import { readdir } from 'node:fs/promises';
import path from 'node:path';
import {
	addDays,
	isCalendarDate,
	isIsoWeek,
	isoWeek,
	toIsoDate,
	weekDates,
	weekdayName,
	weekStart,
	weekTitle
} from '../../cooklang/calendar';
import {
	applyDinnerServings,
	dinnerEntry,
	dinnerServings,
	isDinner,
	dayOverrideFor,
	resolveDinner,
	servingsLabel,
	withDinnerServings,
	type DinnerServings
} from '../../cooklang/dinner';
import { defined } from '../../cooklang/defined';
import {
	addToMenu,
	entryToCooklang,
	parseMenu,
	removeFromMenu,
	serializeMenu,
	splitFrontMatter,
	type Menu,
	type MenuEntry
} from '../../cooklang/menu';
import { quantityText } from '../../cooklang/quantity';
import { referenceAmount, type RecipeSize } from '../../cooklang/reference-amount';
import type { Quantity } from '../../cooklang/types';
import { errorMessage } from '../errors';
import type { Author } from '../git';
import { InputError } from '../input';
import { baseName, cleanPath } from '../paths';
import { StoreError, type RecipeStore } from '../store';
import { entryReferences } from './entry-ref';

interface PlannedDish {
	kind: 'recipe' | 'ingredient';
	path: string | null;
	name: string;
	title: string;
	image: string | null;
	quantity: Quantity | null;
	// The amount as the page shows it.
	amountText: string;
	// Null if cook mode must open the recipe as it is written, and for a loose item.
	cookServings: number | null;
	found: boolean;
}

export interface PlanEntry extends PlannedDish {
	// Names this planned dish in a change of the plan. It stops matching when the dish changes.
	ref: string;
}

interface PlanMeal {
	label: string | null;
	entries: PlanEntry[];
}

export interface PlanDay {
	date: string;
	name: string;
	meals: PlanMeal[];
	// The servings for dinner recipes on this day; `changed` when the day overrides the week.
	dinner: { servings: number | null; changed: boolean };
}

export interface WeekView {
	week: string;
	file: string;
	exists: boolean;
	// Why Sous cannot read the week menu. The days are then empty, and Sous refuses each change of the week.
	problem: string | null;
	previous: string;
	next: string;
	dinnerServings: number | null;
	days: PlanDay[];
	// Days in the file that aren't in this week, kept so nothing written by hand gets lost.
	other: { name: string | null; date: string | null; meals: { label: string | null; entries: PlannedDish[] }[] }[];
}

const WEEK_FILE_RE = /^\d{4}-W\d{2}\.menu$/v;

export function checkWeek(week: string): string {
	if (!isIsoWeek(week)) throw new InputError('"week" must be a week that exists, like 2026-W49');
	return week;
}

export function checkDate(date: string, key = 'date'): string {
	if (!isCalendarDate(date)) throw new InputError(`"${key}" must be a real date like 2026-12-04`);
	return date;
}

export function weekFile(plansDirectory: string, week: string): string {
	return cleanPath(`${plansDirectory}/${checkWeek(week)}.menu`);
}

// Gives dates to days written by hand as just `== Monday ==`.
export function dateDays(menu: Menu, week: string): Menu {
	const dates = weekDates(week);
	return {
		...menu,
		days: menu.days.map((day) => {
			const { name } = day;
			if (!name || day.date) return day;
			const date = dates.find((d) => weekdayName(d).toLowerCase() === name.trim().toLowerCase());
			return date ? { ...day, name: weekdayName(date), date } : day;
		})
	};
}

function titled(meta: Record<string, unknown>, week: string): Record<string, unknown> {
	return Object.keys(meta).length > 0 ? meta : { title: weekTitle(week) };
}

export async function inheritedDinnerServings(store: RecipeStore, plansDirectory: string, week: string): Promise<number | null> {
	let names: string[];
	try {
		const file = path.join(store.root, weekFile(plansDirectory, week));
		names = await readdir(path.dirname(file));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
		throw error;
	}
	const earlier = names
		.filter((name) => WEEK_FILE_RE.test(name))
		.map((name) => name.slice(0, -'.menu'.length))
		.filter((other) => other < week)
		.toSorted((a, b) => b.localeCompare(a));
	for (const other of earlier) {
		const { meta } = splitFrontMatter(await store.readData(weekFile(plansDirectory, other)));
		const servings = dinnerServings(meta).week;
		if (servings !== null) return servings;
	}
	return null;
}

interface WeekFile {
	file: string;
	menu: Menu;
	exists: boolean;
}

// A week without a file starts with the dinner servings of the week before it.
async function parseWeekFile(store: RecipeStore, plansDirectory: string, week: string, file: string): Promise<WeekFile> {
	if (store.dataExists(file)) {
		const text = await store.readExistingData(file);
		const { problem } = splitFrontMatter(text);
		if (problem !== null) throw new StoreError(`The front matter of ${file} cannot be read: ${problem}. Fix the file in git first.`, 409);
		return { file, menu: dateDays(parseMenu(text), week), exists: true };
	}
	const servings = await inheritedDinnerServings(store, plansDirectory, week);
	return { file, menu: { meta: withDinnerServings({ title: weekTitle(week) }, { week: servings, days: {} }), days: [] }, exists: false };
}

async function readWeekMenu(store: RecipeStore, plansDirectory: string, week: string): Promise<WeekFile> {
	const file = weekFile(plansDirectory, week);
	try {
		return await parseWeekFile(store, plansDirectory, week, file);
	} catch (error) {
		if (error instanceof StoreError) throw error;
		throw new StoreError(`The week menu cannot be read: ${errorMessage(error)}`, 500, { cause: error });
	}
}

async function readWeekOrProblem(store: RecipeStore, plansDirectory: string, week: string): Promise<WeekFile & { problem: string | null }> {
	const file = weekFile(plansDirectory, week);
	try {
		return { ...(await readWeekMenu(store, plansDirectory, week)), problem: null };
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
function dishReferences(menu: Menu, date: string): Map<MenuEntry, string> {
	const dishes = menu.days
		.filter((day) => day.date === date)
		.flatMap((day) => day.meals)
		.flatMap(({ label, entries }) => entries.map((entry): DishAt => ({ label, entry })));
	const refs = entryReferences(dishes.map(({ label, entry }) => JSON.stringify([label, entryToCooklang(entry)])));
	// The date comes first, because Sous must find the week menu of a ref.
	return new Map(dishes.map(({ entry }, index) => [entry, `${date}.${defined(refs[index])}`]));
}

export async function readWeek(store: RecipeStore, plansDirectory: string, week: string): Promise<WeekView> {
	const { file, menu, exists, problem } = await readWeekOrProblem(store, plansDirectory, week);
	const recipes = new Map(store.list().map((s) => [s.path, s]));
	const viewDish = (entry: MenuEntry): PlannedDish => {
		if (entry.kind === 'ingredient') {
			return {
				kind: 'ingredient',
				path: null,
				name: entry.name,
				title: entry.name,
				image: null,
				quantity: entry.quantity,
				amountText: quantityText(entry.quantity),
				cookServings: null,
				found: true
			};
		}
		const summary = recipes.get(entry.path);
		const size: RecipeSize = summary ?? { servings: null, yield: [] };
		const { servings, text } = referenceAmount(entry.quantity, size);
		return {
			kind: 'recipe',
			path: entry.path,
			name: baseName(entry.path),
			title: summary?.title ?? baseName(entry.path),
			image: summary?.image ?? null,
			quantity: entry.quantity,
			amountText: text,
			// Cook mode cannot scale a recipe without recipe servings.
			cookServings: size.servings === null || !entry.quantity ? null : servings,
			found: summary !== undefined
		};
	};
	const dates = weekDates(week);
	const dinner = dinnerServings(menu.meta);
	const days = dates.map((date) => {
		const refs = dishReferences(menu, date);
		const viewEntry = (entry: MenuEntry): PlanEntry => ({ ...viewDish(entry), ref: defined(refs.get(entry)) });
		return {
			date,
			name: weekdayName(date),
			meals: menu.days
				.filter((d) => d.date === date)
				.flatMap((d) => d.meals.map((meal) => ({ label: meal.label, entries: meal.entries.map((entry) => viewEntry(entry)) }))),
			dinner: { servings: resolveDinner(dinner, date), changed: Object.hasOwn(dinner.days, date) }
		};
	});
	const other = menu.days
		.filter((d) => !d.date || !dates.includes(d.date))
		.map((d) => {
			return {
				name: d.name,
				date: d.date,
				meals: d.meals.map((meal) => ({ label: meal.label, entries: meal.entries.map((entry) => viewDish(entry)) }))
			};
		});
	const start = weekStart(week);
	return {
		week,
		file,
		exists,
		problem,
		previous: isoWeek(addDays(start, -7)),
		next: isoWeek(addDays(start, 7)),
		dinnerServings: dinner.week,
		days,
		other
	};
}

interface CurrentWeeks {
	weeks: WeekView[];
	error: string | null;
}

const HOUR_MS = 3_600_000;

// The browser picks its current week, because its time zone can differ from the server's. It is UTC-12 to UTC+14.
export async function readCurrentWeeks(store: RecipeStore, plansDirectory: string, now = new Date()): Promise<CurrentWeeks> {
	const dates = [-12, 14].map((hours) => toIsoDate(new Date(now.getTime() + hours * HOUR_MS)));
	const current = [...new Set(dates.map((date) => isoWeek(date)))];
	const weeks = await Promise.all(current.map((week) => readWeek(store, plansDirectory, week)));
	const error = weeks.find(({ problem }) => problem !== null)?.problem ?? null;
	return { weeks: error === null ? weeks : [], error };
}

function checkEntry(store: RecipeStore, entry: MenuEntry): MenuEntry {
	if (entry.kind === 'recipe') {
		const path = cleanPath(entry.path);
		if (!store.exists(path)) throw new StoreError(`${path} does not exist`, 404);
		return { ...entry, path };
	}
	if (!entry.name.trim()) throw new InputError('Name what to add');
	return entry;
}

function entryName(entry: MenuEntry): string {
	return entry.kind === 'recipe' ? baseName(entry.path) : entry.name;
}

function withEntry(store: RecipeStore, menu: Menu, week: string, date: string, label: string | null, entry: MenuEntry): Menu {
	const meta = titled(menu.meta, week);
	const trimmed = label?.trim() ?? '';
	const meal = trimmed === '' ? null : trimmed;
	return isDinner(meal) ? withDinnerEntry(store, { ...menu, meta }, date, meal, entry) : addToMenu({ ...menu, meta }, date, meal, entry);
}

function withDinnerEntry(store: RecipeStore, menu: Menu, date: string, meal: string | null, entry: MenuEntry): Menu {
	const settings = dinnerServings(menu.meta);
	const given = resolveDinner(settings, date);
	const isScalable = servingsKnown(store);
	const recipe = entry.kind === 'recipe' ? store.list().find(({ path }) => path === entry.path) : undefined;
	if (given !== null || !recipe) return addToMenu(menu, date, meal, dinnerEntry(entry, given, isScalable));
	const { servings } = referenceAmount(entry.quantity, recipe);
	const override = dayOverrideFor(servings, recipe.servings);
	// An amount that cannot be the day override stays on the dish, for example 2.5 servings.
	const added = addToMenu(menu, date, meal, servings === recipe.servings ? dinnerEntry(entry, null, isScalable) : entry);
	if (override === null) return added;
	const meta = withDinnerServings(menu.meta, { ...settings, days: { ...settings.days, [date]: override } });
	return applyDinnerServings({ ...added, meta }, [date], isScalable);
}

function notPlanned(): StoreError {
	return new StoreError('That dish is no longer planned', 404);
}

function dateOfReference(ref: string): string {
	const date = ref.slice(0, 'YYYY-MM-DD'.length);
	if (!isCalendarDate(date)) throw notPlanned();
	return date;
}

function withoutEntry(menu: Menu, date: string, ref: string): { menu: Menu; entry: MenuEntry } {
	const [entry] = [...dishReferences(menu, date)].find(([, each]) => each === ref) ?? [];
	if (!entry) throw notPlanned();
	return { menu: removeFromMenu(menu, entry), entry };
}

export async function addToPlan(
	store: RecipeStore,
	author: Author,
	plansDirectory: string,
	date: string,
	label: string | null,
	entry: MenuEntry
): Promise<void> {
	const week = isoWeek(checkDate(date));
	const clean = checkEntry(store, entry);
	await store.update(author, async (tx) => {
		const { file, menu } = await readWeekMenu(store, plansDirectory, week);
		const updated = withEntry(store, menu, week, date, label, clean);
		await tx.write(file, serializeMenu(updated), `Plan ${entryName(clean)} on ${weekdayName(date)} ${date}`);
	});
}

export async function removeFromPlan(store: RecipeStore, author: Author, plansDirectory: string, ref: string): Promise<MenuEntry> {
	const date = dateOfReference(ref);
	const week = isoWeek(date);
	return store.update(author, async (tx) => {
		const { file, menu } = await readWeekMenu(store, plansDirectory, week);
		const removed = withoutEntry(menu, date, ref);
		await tx.write(file, serializeMenu(removed.menu), `Unplan ${entryName(removed.entry)} on ${weekdayName(date)} ${date}`);
		return removed.entry;
	});
}

// Checks the destination before it writes, and writes the destination before the source.
export async function moveInPlan(
	store: RecipeStore,
	author: Author,
	plansDirectory: string,
	ref: string,
	to: { date: string; label: string | null }
): Promise<void> {
	const fromDate = dateOfReference(ref);
	const fromWeek = isoWeek(fromDate);
	const toWeek = isoWeek(checkDate(to.date));
	await store.update(author, async (tx) => {
		const source = await readWeekMenu(store, plansDirectory, fromWeek);
		const removed = withoutEntry(source.menu, fromDate, ref);
		const entry = checkEntry(store, removed.entry);
		const isSameWeek = fromWeek === toWeek;
		const target = isSameWeek ? { file: source.file, menu: removed.menu } : await readWeekMenu(store, plansDirectory, toWeek);
		const message = `Move ${entryName(entry)} to ${weekdayName(to.date)} ${to.date}`;
		await tx.write(target.file, serializeMenu(withEntry(store, target.menu, toWeek, to.date, to.label, entry)), message);
		if (!isSameWeek) await tx.write(source.file, serializeMenu(removed.menu), message);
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
	plansDirectory: string,
	week: string,
	date: string | null,
	servings: number | null
): Promise<void> {
	const dates = weekDates(checkWeek(week));
	if (date !== null && !dates.includes(checkDate(date))) throw new InputError(`${date} is not in ${weekTitle(week)}`);
	await store.update(author, async (tx) => {
		const { file, menu } = await readWeekMenu(store, plansDirectory, week);
		const current = dinnerServings(menu.meta);
		const days = Object.fromEntries(Object.entries(current.days).filter(([day]) => day !== date));
		if (date !== null && servings !== null) days[date] = servings;
		const next: DinnerServings = { week: date === null ? servings : current.week, days };
		const meta = withDinnerServings(titled(menu.meta, week), next);
		const updated = applyDinnerServings({ ...menu, meta }, date === null ? dates : [date], servingsKnown(store));
		await tx.write(file, serializeMenu(updated), dinnerMessage(week, date, servings));
	});
}

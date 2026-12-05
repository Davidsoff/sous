import { readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { applyDinnerServings, dinnerEntry, dinnerServings, isDinner, resolveDinner, withDinnerServings, type DinnerServings } from '../../cooklang/dinner';
import {
	addDays,
	addToMenu,
	isoWeek,
	parseMenu,
	removeFromMenu,
	serializeMenu,
	splitFrontMatter,
	weekDates,
	weekdayName,
	weekStart,
	type Menu,
	type MenuEntry
} from '../../cooklang/menu';
import type { Quantity } from '../../cooklang/types';
import type { Author } from '../git';
import { cleanPath } from '../paths';
import { StoreError, type RecipeStore } from '../store';

export interface PlanEntry {
	kind: 'recipe' | 'ingredient';
	path: string | null;
	name: string;
	title: string;
	image: string | null;
	quantity: Quantity | null;
	found: boolean;
}

export interface PlanMeal {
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
	previous: string;
	next: string;
	dinnerServings: number | null;
	days: PlanDay[];
	// Days in the file that aren't in this week, kept so nothing written by hand gets lost.
	other: Array<{ name: string | null; date: string | null; meals: PlanMeal[] }>;
}

const WEEK_RE = /^\d{4}-W\d{2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEK_FILE_RE = /^(\d{4}-W\d{2})\.menu$/;

export function checkWeek(week: string): string {
	if (!WEEK_RE.test(week)) throw new StoreError(`"${week}" is not a week like 2026-W49`, 400);
	return week;
}

export function checkDate(date: string): string {
	if (!DATE_RE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new StoreError(`"${date}" is not a date like 2026-12-04`, 400);
	return date;
}

export function weekFile(plansDir: string, week: string): string {
	return cleanPath(`${plansDir}/${checkWeek(week)}.menu`);
}

// Gives dates to days written by hand as just `== Monday ==`.
export function dateDays(menu: Menu, week: string): Menu {
	const dates = weekDates(week);
	return {
		...menu,
		days: menu.days.map((day) => {
			if (day.date || !day.name) return day;
			const date = dates.find((d) => weekdayName(d).toLowerCase() === day.name!.trim().toLowerCase());
			return date ? { ...day, name: weekdayName(date), date } : day;
		})
	};
}

function weekTitle(week: string): string {
	return `Week ${week.slice(6)}, ${week.slice(0, 4)}`;
}

function titled(meta: Record<string, unknown>, week: string): Record<string, unknown> {
	return Object.keys(meta).length ? meta : { title: weekTitle(week) };
}

function servingsText(servings: number): string {
	return `${servings} ${servings === 1 ? 'serving' : 'servings'}`;
}

export async function inheritedDinnerServings(store: RecipeStore, plansDir: string, week: string): Promise<number | null> {
	let names: string[];
	try {
		names = await readdir(dirname(join(store.root, weekFile(plansDir, week))));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
		throw error;
	}
	const earlier = names
		.map((name) => WEEK_FILE_RE.exec(name)?.[1])
		.filter((other): other is string => other !== undefined && other < week)
		.sort()
		.reverse();
	for (const other of earlier) {
		const servings = dinnerServings(splitFrontMatter(await store.readData(weekFile(plansDir, other))).meta).week;
		if (servings !== null) return servings;
	}
	return null;
}

// A week without a file starts with the dinner servings of the week before it.
async function readWeekMenu(store: RecipeStore, plansDir: string, week: string): Promise<{ file: string; menu: Menu; exists: boolean }> {
	const file = weekFile(plansDir, week);
	if (store.dataExists(file)) return { file, menu: dateDays(parseMenu(await store.readData(file)), week), exists: true };
	const servings = await inheritedDinnerServings(store, plansDir, week);
	return { file, menu: { meta: withDinnerServings({ title: weekTitle(week) }, { week: servings, days: {} }), days: [] }, exists: false };
}

function servingsKnown(store: RecipeStore): (path: string) => boolean {
	const known = new Set(store.list().flatMap((summary) => (summary.servings === null ? [] : summary.path)));
	return (path) => known.has(path);
}

export async function readWeek(store: RecipeStore, plansDir: string, week: string): Promise<WeekView> {
	const { file, menu, exists } = await readWeekMenu(store, plansDir, week);
	const recipes = new Map(store.list().map((s) => [s.path, s]));
	const viewMeal = (meal: Menu['days'][number]['meals'][number]): PlanMeal => ({
		label: meal.label,
		entries: meal.entries.map((entry): PlanEntry => {
			if (entry.kind === 'ingredient') {
				return { kind: 'ingredient', path: null, name: entry.name, title: entry.name, image: null, quantity: entry.quantity, found: true };
			}
			const summary = recipes.get(entry.path);
			return {
				kind: 'recipe',
				path: entry.path,
				name: entry.path.split('/').pop()!,
				title: summary?.title ?? entry.path.split('/').pop()!,
				image: summary?.image ?? null,
				quantity: entry.quantity,
				found: summary !== undefined
			};
		})
	});
	const dates = weekDates(week);
	const dinner = dinnerServings(menu.meta);
	const days = dates.map((date) => ({
		date,
		name: weekdayName(date),
		meals: menu.days.filter((d) => d.date === date).flatMap((d) => d.meals.map(viewMeal)),
		dinner: { servings: resolveDinner(dinner, date), changed: date in dinner.days }
	}));
	const other = menu.days.filter((d) => !d.date || !dates.includes(d.date)).map((d) => ({ name: d.name, date: d.date, meals: d.meals.map(viewMeal) }));
	const start = weekStart(week);
	return { week, file, exists, previous: isoWeek(addDays(start, -7)), next: isoWeek(addDays(start, 7)), dinnerServings: dinner.week, days, other };
}

export async function addToPlan(store: RecipeStore, author: Author, plansDir: string, date: string, label: string | null, entry: MenuEntry): Promise<void> {
	const week = isoWeek(checkDate(date));
	if (entry.kind === 'recipe') {
		entry = { ...entry, path: cleanPath(entry.path) };
		if (!store.exists(entry.path)) throw new StoreError(`${entry.path} does not exist`, 404);
	} else if (!entry.name.trim()) {
		throw new StoreError('Name what to add', 400);
	}
	const { file, menu } = await readWeekMenu(store, plansDir, week);
	const meta = titled(menu.meta, week);
	const meal = label?.trim() || null;
	if (isDinner(meal)) entry = dinnerEntry(entry, resolveDinner(dinnerServings(meta), date), servingsKnown(store));
	const updated = addToMenu({ ...menu, meta }, date, meal, entry);
	const name = entry.kind === 'recipe' ? entry.path.split('/').pop() : entry.name;
	await store.writeData(file, serializeMenu(updated), author, `Plan ${name} on ${weekdayName(date)} ${date}`);
}

export async function removeFromPlan(store: RecipeStore, author: Author, plansDir: string, date: string, mealIndex: number, entryIndex: number): Promise<MenuEntry> {
	const week = isoWeek(checkDate(date));
	const { file, menu } = await readWeekMenu(store, plansDir, week);
	const meals = menu.days.filter((d) => d.date === date).flatMap((d) => d.meals);
	const entry = meals[mealIndex]?.entries[entryIndex];
	if (!entry) throw new StoreError('That meal is no longer planned', 404);
	// Several sections can share a date; merge them so the indexes line up with the view.
	const merged: Menu = {
		...menu,
		days: menu.days
			.filter((d) => d.date !== date || d === menu.days.find((x) => x.date === date))
			.map((d) => (d.date === date ? { ...d, meals } : d))
	};
	const updated = removeFromMenu(merged, date, mealIndex, entryIndex);
	const name = entry.kind === 'recipe' ? entry.path.split('/').pop() : entry.name;
	await store.writeData(file, serializeMenu(updated), author, `Unplan ${name} on ${weekdayName(date)} ${date}`);
	return entry;
}

export async function moveInPlan(
	store: RecipeStore,
	author: Author,
	plansDir: string,
	from: { date: string; meal: number; entry: number },
	to: { date: string; label: string | null }
): Promise<void> {
	const entry = await removeFromPlan(store, author, plansDir, from.date, from.meal, from.entry);
	await addToPlan(store, author, plansDir, to.date, to.label, entry);
}

function dinnerMessage(week: string, date: string | null, servings: number | null): string {
	if (date === null) return servings === null ? `Remove the dinner servings for ${weekTitle(week)}` : `Set dinner to ${servingsText(servings)} for ${weekTitle(week)}`;
	const day = `${weekdayName(date)} ${date}`;
	return servings === null ? `Use the week's dinner servings on ${day}` : `Set dinner to ${servingsText(servings)} on ${day}`;
}

// Without a date this sets the week's default; with one it overrides that day. Null removes it.
export async function setDinnerServings(store: RecipeStore, author: Author, plansDir: string, week: string, date: string | null, servings: number | null): Promise<void> {
	const dates = weekDates(checkWeek(week));
	if (date !== null && !dates.includes(checkDate(date))) throw new StoreError(`${date} is not in ${weekTitle(week)}`, 400);
	const { file, menu } = await readWeekMenu(store, plansDir, week);
	const current = dinnerServings(menu.meta);
	const days = Object.fromEntries(Object.entries(current.days).filter(([day]) => day !== date));
	if (date !== null && servings !== null) days[date] = servings;
	const next: DinnerServings = date === null ? { week: servings, days } : { week: current.week, days };
	const meta = withDinnerServings(titled(menu.meta, week), next);
	const updated = applyDinnerServings({ ...menu, meta }, date === null ? dates : [date], servingsKnown(store));
	await store.writeData(file, serializeMenu(updated), author, dinnerMessage(week, date, servings));
}

import { isoWeek, parseIsoDate, weekDates, weekStart } from '../cooklang/menu';
import { firstNumber, quantityText } from '../cooklang/quantity';
import type { Quantity, RecipeSummary } from '../cooklang/types';
import { recipeUrl } from './api';

export type PlanRecipe = Pick<RecipeSummary, 'path' | 'title' | 'folder' | 'image' | 'servings' | 'tags' | 'ingredients'>;

export const MEAL_LABELS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
export const CUSTOM_LABEL = 'custom';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function localIsoDate(date: Date = new Date()): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function currentWeek(date: Date = new Date()): string {
	return isoWeek(localIsoDate(date));
}

export function isPlanWeek(week: string): boolean {
	const match = /^(\d{4})-W(\d{2})$/.exec(week);
	if (!match || Number(match[2]) < 1) return false;
	return isoWeek(weekStart(week)) === week;
}

export function planUrl(week: string): string {
	return `/plan/${week}`;
}

export function weekTitle(week: string): string {
	return `Week ${Number(week.slice(6))}, ${week.slice(0, 4)}`;
}

function parts(date: string): { day: number; month: string; year: number } {
	const d = parseIsoDate(date);
	return { day: d.getUTCDate(), month: MONTHS[d.getUTCMonth()], year: d.getUTCFullYear() };
}

export function shortDate(date: string): string {
	const { day, month } = parts(date);
	return `${day} ${month}`;
}

export function weekRange(week: string): string {
	const dates = weekDates(week);
	const first = parts(dates[0]);
	const last = parts(dates[6]);
	if (first.year !== last.year) return `${first.day} ${first.month} ${first.year} – ${last.day} ${last.month} ${last.year}`;
	if (first.month !== last.month) return `${first.day} ${first.month} – ${last.day} ${last.month} ${last.year}`;
	return `${first.day}–${last.day} ${last.month} ${last.year}`;
}

function sameText(a: string, b: string): boolean {
	return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function mealLabels(used: Array<string | null>): string[] {
	const labels = [...MEAL_LABELS];
	for (const label of used) {
		if (label?.trim() && !labels.some((known) => sameText(known, label))) labels.push(label.trim());
	}
	return labels;
}

export function mealHeading(label: string | null): string {
	return label?.trim() || 'Meal';
}

export function recipeOptions(recipes: PlanRecipe[]): Array<{ value: string; label: string; keywords: string[] }> {
	const counts = new Map<string, number>();
	for (const recipe of recipes) counts.set(recipe.title.toLowerCase(), (counts.get(recipe.title.toLowerCase()) ?? 0) + 1);
	return recipes
		.map((recipe) => {
			const shared = (counts.get(recipe.title.toLowerCase()) ?? 0) > 1;
			const where = recipe.folder || 'top folder';
			return {
				value: recipe.path,
				label: shared ? `${recipe.title} (${where})` : recipe.title,
				keywords: [...recipe.tags, ...recipe.ingredients, recipe.folder].filter(Boolean)
			};
		})
		.sort((a, b) => a.label.localeCompare(b.label));
}

export function servingsQuantity(servings: number | null): string | null {
	return servings !== null && servings > 0 ? `${servings}%servings` : null;
}

export function entryServings(quantity: Quantity | null, recipeServings: number | null): number | null {
	if (!quantity) return recipeServings;
	const amount = firstNumber(quantity.value);
	if (amount === null) return null;
	const unit = quantity.unit?.trim().toLowerCase() ?? null;
	if (unit === 'servings' || unit === 'serving') return amount;
	if (unit === null && recipeServings !== null) return amount * recipeServings;
	return null;
}

export function entryAmount(kind: 'recipe' | 'ingredient', quantity: Quantity | null, recipeServings: number | null): string {
	if (kind === 'ingredient') return quantityText(quantity);
	const servings = entryServings(quantity, recipeServings);
	if (servings !== null) return `${servings} ${servings === 1 ? 'serving' : 'servings'}`;
	if (quantity && !quantity.unit) return `× ${quantityText(quantity)}`;
	return quantityText(quantity);
}

export function cookUrl(path: string, servings: number | null): string {
	const base = recipeUrl(path, '/cook');
	return servings === null ? base : `${base}?servings=${servings}`;
}

export interface AddMeal {
	date: string;
	label: string | null;
	recipe: string | null;
	name: string;
	servings: number | null;
}

export function addMealBody(meal: AddMeal): Record<string, unknown> {
	const label = meal.label?.trim() || null;
	if (meal.recipe) return { action: 'add', date: meal.date, label, path: meal.recipe, quantity: servingsQuantity(meal.servings) };
	return { action: 'add', date: meal.date, label, name: meal.name.trim() };
}

export interface EntryRef {
	date: string;
	meal: number;
	entry: number;
}

export function removeBody(ref: EntryRef): Record<string, unknown> {
	return { action: 'remove', date: ref.date, meal: ref.meal, entry: ref.entry };
}

export function moveBody(ref: EntryRef, toDate: string, toLabel: string | null): Record<string, unknown> {
	return { action: 'move', date: ref.date, meal: ref.meal, entry: ref.entry, toDate, toLabel: toLabel?.trim() || null };
}

export function chosenLabel(choice: string | null, custom: string): string | null {
	if (choice === CUSTOM_LABEL) return custom.trim() || null;
	return choice?.trim() || null;
}

export function labelChoice(label: string | null, labels: string[]): { choice: string; custom: string } {
	if (!label?.trim()) return { choice: 'Dinner', custom: '' };
	const known = labels.find((l) => sameText(l, label));
	return known ? { choice: known, custom: '' } : { choice: CUSTOM_LABEL, custom: label.trim() };
}

export function plannedCount(days: Array<{ meals: Array<{ entries: unknown[] }> }>): number {
	return days.reduce((sum, day) => sum + day.meals.reduce((n, meal) => n + meal.entries.length, 0), 0);
}

export function servingsLabel(servings: number): string {
	return `${servings} ${servings === 1 ? 'serving' : 'servings'}`;
}

export function dinnerText(dinner: { servings: number | null; changed: boolean }): string {
	if (dinner.servings === null) return 'Dinner as each recipe serves';
	return `Dinner for ${dinner.servings}${dinner.changed ? ' (changed)' : ''}`;
}

export function dinnerServingsBody(week: string, date: string | null, servings: number | null): Record<string, unknown> {
	return date === null ? { action: 'set-dinner-servings', week, servings } : { action: 'set-dinner-servings', week, date, servings };
}

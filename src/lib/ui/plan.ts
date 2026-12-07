import { isoWeek, parseIsoDate, weekDates } from '../cooklang/calendar';
import { isServingsUnit, servingsAmount, servingsLabel } from '../cooklang/dinner';
import { firstNumber, quantityText, quantityToCooklang } from '../cooklang/quantity';
import type { Quantity, RecipeSummary } from '../cooklang/types';

export type PlanRecipe = Pick<RecipeSummary, 'path' | 'title' | 'folder' | 'image' | 'servings' | 'tags' | 'ingredients'>;

const MEAL_LABELS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
export const CUSTOM_LABEL = 'custom';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad(n: number): string {
	return String(n).padStart(2, '0');
}

export function localIsoDate(date: Date = new Date()): string {
	return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function currentWeek(date: Date = new Date()): string {
	return isoWeek(localIsoDate(date));
}

export function planUrl(week: string): string {
	return `/plan/${week}`;
}

export function weekTitle(week: string): string {
	return `Week ${String(Number(week.slice(6)))}, ${week.slice(0, 4)}`;
}

function parts(date: string): { day: string; month: string; year: string } {
	const d = parseIsoDate(date);
	return { day: String(d.getUTCDate()), month: MONTHS.at(d.getUTCMonth()) ?? '', year: String(d.getUTCFullYear()) };
}

export function shortDate(date: string): string {
	const { day, month } = parts(date);
	return `${day} ${month}`;
}

export function weekRange(week: string): string {
	const [monday = '', ...rest] = weekDates(week);
	const first = parts(monday);
	const last = parts(rest.at(-1) ?? monday);
	if (first.year !== last.year) return `${first.day} ${first.month} ${first.year} – ${last.day} ${last.month} ${last.year}`;
	if (first.month !== last.month) return `${first.day} ${first.month} – ${last.day} ${last.month} ${last.year}`;
	return `${first.day}–${last.day} ${last.month} ${last.year}`;
}

function isSameText(a: string, b: string): boolean {
	return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function mealLabels(used: (string | null)[]): string[] {
	const labels = [...MEAL_LABELS];
	for (const label of used) {
		if (label?.trim() && labels.every((known) => !isSameText(known, label))) labels.push(label.trim());
	}
	return labels;
}

function cleanLabel(label: string | null | undefined): string | null {
	const text = label?.trim();
	return text === undefined || text === '' ? null : text;
}

export function mealHeading(label: string | null): string {
	return cleanLabel(label) ?? 'Meal';
}

export function recipeOptions(recipes: PlanRecipe[]): { value: string; label: string; keywords: string[] }[] {
	const counts = new Map<string, number>();
	for (const recipe of recipes) counts.set(recipe.title.toLowerCase(), (counts.get(recipe.title.toLowerCase()) ?? 0) + 1);
	return recipes
		.map((recipe) => {
			const isShared = (counts.get(recipe.title.toLowerCase()) ?? 0) > 1;
			const where = recipe.folder || 'top folder';
			return {
				value: recipe.path,
				label: isShared ? `${recipe.title} (${where})` : recipe.title,
				keywords: [...recipe.tags, ...recipe.ingredients, recipe.folder].filter(Boolean)
			};
		})
		.toSorted((a, b) => a.label.localeCompare(b.label));
}

// A recipe without its own servings (base null or 0) cannot scale to a number of servings.
export function servingsQuantity(servings: number | null, base: number | null = 1): string | null {
	const count = servings ?? 0;
	return !base || count <= 0 ? null : quantityToCooklang(servingsAmount(count));
}

export function entryServings(quantity: Quantity | null, recipeServings: number | null): number | null {
	if (!quantity) return recipeServings;
	const amount = firstNumber(quantity.value);
	if (amount === null) return null;
	if (isServingsUnit(quantity.unit)) return amount;
	if (recipeServings !== null && quantity.unit === null) return amount * recipeServings;
	return null;
}

export function entryAmount(kind: 'recipe' | 'ingredient', quantity: Quantity | null, recipeServings: number | null): string {
	if (kind === 'ingredient') return quantityText(quantity);
	const servings = entryServings(quantity, recipeServings);
	if (servings !== null) return servingsLabel(servings);
	if (quantity && !quantity.unit) return `× ${quantityText(quantity)}`;
	return quantityText(quantity);
}

export interface AddMeal {
	date: string;
	label: string | null;
	recipe: string | null;
	name: string;
	servings: number | null;
	baseServings?: number | null;
}

export function addMealBody(meal: AddMeal): Record<string, unknown> {
	const label = cleanLabel(meal.label);
	return meal.recipe
		? { action: 'add', date: meal.date, label, path: meal.recipe, quantity: servingsQuantity(meal.servings, meal.baseServings) }
		: { action: 'add', date: meal.date, label, name: meal.name.trim() };
}

export interface EntryReference {
	date: string;
	meal: number;
	entry: number;
}

export function removeBody(ref: EntryReference): Record<string, unknown> {
	return { action: 'remove', date: ref.date, meal: ref.meal, entry: ref.entry };
}

export function moveBody(ref: EntryReference, toDate: string, toLabel: string | null): Record<string, unknown> {
	return { action: 'move', date: ref.date, meal: ref.meal, entry: ref.entry, toDate, toLabel: cleanLabel(toLabel) };
}

export function chosenLabel(choice: string | null, custom: string): string | null {
	return cleanLabel(choice === CUSTOM_LABEL ? custom : choice);
}

export function labelChoice(label: string | null, labels: string[]): { choice: string; custom: string } {
	if (!label?.trim()) return { choice: 'Dinner', custom: '' };
	const known = labels.find((l) => isSameText(l, label));
	return known ? { choice: known, custom: '' } : { choice: CUSTOM_LABEL, custom: label.trim() };
}

export function plannedCount(days: { meals: { entries: unknown[] }[] }[]): number {
	return days.reduce((sum, day) => sum + day.meals.reduce((n, meal) => n + meal.entries.length, 0), 0);
}

export function dinnerText(dinner: { servings: number | null; changed: boolean }): string {
	if (dinner.servings === null) return 'Dinner as each recipe serves';
	return `Dinner for ${String(dinner.servings)}${dinner.changed ? ' (changed)' : ''}`;
}

export function dinnerServingsBody(week: string, date: string | null, servings: number | null): Record<string, unknown> {
	return date === null ? { action: 'set-dinner-servings', week, servings } : { action: 'set-dinner-servings', week, date, servings };
}

export type { EntryReference as EntryRef };

export { isIsoWeek as isPlanWeek } from '../cooklang/calendar';

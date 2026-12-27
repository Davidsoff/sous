import type { Menu, MenuEntry } from './menu';
import type { Quantity } from './types';

const DINNER_SERVINGS = 'dinner servings';
const DINNER_SERVINGS_BY_DAY = 'dinner servings by day';
export const MAX_SERVINGS = 100;

export interface DinnerServings {
	week: number | null;
	days: Record<string, number>;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/v;

export function servingsCount(value: unknown): number | null {
	const number = typeof value === 'string' || typeof value === 'number' ? Number(value) : NaN;
	return Number.isSafeInteger(number) && number >= 1 && number <= MAX_SERVINGS ? number : null;
}

export function isDinner(label: string | null): boolean {
	return label?.trim().toLowerCase() === 'dinner';
}

export function dinnerServings(meta: Record<string, unknown>): DinnerServings {
	const byDay = meta[DINNER_SERVINGS_BY_DAY];
	const days: Record<string, number> = {};
	if (byDay !== null && typeof byDay === 'object' && !Array.isArray(byDay)) {
		for (const [date, value] of Object.entries(byDay)) {
			const servings = servingsCount(value);
			if (servings !== null && DATE_RE.test(date)) days[date] = servings;
		}
	}
	return { week: servingsCount(meta[DINNER_SERVINGS]), days };
}

export function resolveDinner(settings: DinnerServings, date: string): number | null {
	return (Object.hasOwn(settings.days, date) ? settings.days[date] : undefined) ?? settings.week;
}

export function withDinnerServings(meta: Record<string, unknown>, settings: DinnerServings): Record<string, unknown> {
	const days = Object.entries(settings.days).toSorted(([a], [b]) => a.localeCompare(b));
	return {
		...meta,
		[DINNER_SERVINGS]: settings.week ?? undefined,
		[DINNER_SERVINGS_BY_DAY]: days.length > 0 ? Object.fromEntries(days) : undefined
	};
}

export function servingsAmount(servings: number): Quantity {
	return { value: { kind: 'number', value: servings }, unit: 'servings', scalable: true };
}

export function isServingsUnit(unit: string | null | undefined): boolean {
	const key = unit?.trim().toLowerCase();
	return key === 'servings' || key === 'serving';
}

export function servingsLabel(servings: number): string {
	return `${String(servings)} ${servings === 1 ? 'serving' : 'servings'}`;
}

// The day override that a recipe sets when it goes into a dinner without dinner servings. Null if the dinner stays without.
export function dayOverrideFor(servings: number | null, recipeServings: number | null): number | null {
	return recipeServings === null || servings === recipeServings ? null : servingsCount(servings);
}

// With no servings to use, an entry goes back to the recipe's own servings.
export function dinnerEntry(entry: MenuEntry, servings: number | null, isScalable: (path: string) => boolean): MenuEntry {
	if (entry.kind !== 'recipe' || !isScalable(entry.path)) return entry;
	if (servings !== null) return { ...entry, quantity: servingsAmount(servings) };
	return entry.quantity && isServingsUnit(entry.quantity.unit) ? { ...entry, quantity: null } : entry;
}

export function applyDinnerServings(menu: Menu, dates: string[], isScalable: (path: string) => boolean): Menu {
	const settings = dinnerServings(menu.meta);
	return {
		...menu,
		days: menu.days.map((day) => {
			if (!day.date || !dates.includes(day.date)) return day;
			const servings = resolveDinner(settings, day.date);
			return {
				...day,
				meals: day.meals.map((meal) =>
					isDinner(meal.label) ? { ...meal, entries: meal.entries.map((entry) => dinnerEntry(entry, servings, isScalable)) } : meal
				)
			};
		})
	};
}

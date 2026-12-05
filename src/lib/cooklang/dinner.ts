import type { Menu, MenuEntry } from './menu';
import type { Quantity } from './types';

export const DINNER_SERVINGS = 'dinner servings';
export const DINNER_SERVINGS_BY_DAY = 'dinner servings by day';
export const MAX_SERVINGS = 100;

export interface DinnerServings {
	week: number | null;
	days: Record<string, number>;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function servingsCount(value: unknown): number | null {
	const number = typeof value === 'string' ? Number(value) : value;
	return typeof number === 'number' && Number.isInteger(number) && number >= 1 && number <= MAX_SERVINGS ? number : null;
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
	return settings.days[date] ?? settings.week;
}

export function withDinnerServings(meta: Record<string, unknown>, settings: DinnerServings): Record<string, unknown> {
	const days = Object.entries(settings.days).sort(([a], [b]) => a.localeCompare(b));
	return {
		...meta,
		[DINNER_SERVINGS]: settings.week ?? undefined,
		[DINNER_SERVINGS_BY_DAY]: days.length ? Object.fromEntries(days) : undefined
	};
}

export function servingsAmount(servings: number): Quantity {
	return { value: { kind: 'number', value: servings }, unit: 'servings', scalable: true };
}

function isServings(quantity: Quantity): boolean {
	const unit = quantity.unit?.trim().toLowerCase();
	return unit === 'servings' || unit === 'serving';
}

// With no servings to use, an entry goes back to the recipe's own servings.
export function dinnerEntry(entry: MenuEntry, servings: number | null, scalable: (path: string) => boolean): MenuEntry {
	if (entry.kind !== 'recipe' || !scalable(entry.path)) return entry;
	if (servings !== null) return { ...entry, quantity: servingsAmount(servings) };
	return entry.quantity && isServings(entry.quantity) ? { ...entry, quantity: null } : entry;
}

export function applyDinnerServings(menu: Menu, dates: string[], scalable: (path: string) => boolean): Menu {
	const settings = dinnerServings(menu.meta);
	return {
		...menu,
		days: menu.days.map((day) => {
			if (!day.date || !dates.includes(day.date)) return day;
			const servings = resolveDinner(settings, day.date);
			return {
				...day,
				meals: day.meals.map((meal) => (isDinner(meal.label) ? { ...meal, entries: meal.entries.map((entry) => dinnerEntry(entry, servings, scalable)) } : meal))
			};
		})
	};
}

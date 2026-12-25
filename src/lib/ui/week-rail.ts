import { isoWeek } from '../cooklang/calendar';
import { isDinner } from '../cooklang/dinner';
import type { Quantity } from '../cooklang/types';
import { recipeUrl } from './api';
import { cookUrl } from './links';
import { entryServings } from './plan';
import { isChromeHidden, isWithin } from './shell';

interface PlannedDish {
	title: string;
	path: string | null;
	image: string | null;
	found: boolean;
	quantity: Quantity | null;
}

interface PlannedDay {
	date: string;
	meals: { label: string | null; entries: PlannedDish[] }[];
	dinner: { servings: number | null };
}

export interface PlannedWeek {
	week: string;
	days: PlannedDay[];
}

interface RailDay {
	date: string;
	when: 'past' | 'today' | 'later';
	dishes: { title: string; href: string | null }[];
	// The first recipe of the day that exists, with the link to cook it.
	first: { title: string; image: string | null; servings: number | null; href: string } | null;
}

export type RailPlace = 'always' | 'wide';

// `wide` shows the week rail only on a wide screen. The plan page shows the week already, and cook mode shows only the steps.
export function railPlace(pathname: string): RailPlace | null {
	if (isChromeHidden(pathname) || isWithin(pathname, '/plan')) return null;
	return pathname === '/' ? 'always' : 'wide';
}

function dayWhen(date: string, today: string): RailDay['when'] {
	if (date === today) return 'today';
	return date < today ? 'past' : 'later';
}

function railDay({ date, meals, dinner }: PlannedDay, today: string): RailDay {
	const dinnerDishes = meals.filter((meal) => isDinner(meal.label)).flatMap((meal) => meal.entries);
	const hasDinner = dinnerDishes.length > 0;
	const planned = hasDinner ? dinnerDishes : meals.flatMap((meal) => meal.entries);
	const dishes: RailDay['dishes'] = [];
	let first: RailDay['first'] = null;
	for (const { title, path, image, found, quantity } of planned) {
		if (path === null || !found) {
			dishes.push({ title, href: null });
			continue;
		}
		dishes.push({ title, href: recipeUrl(path) });
		// Dinner servings are only for dinner (ADR 0011).
		const servings = hasDinner ? dinner.servings : entryServings(quantity, null);
		first ??= { title, image, servings, href: cookUrl(path, servings) };
	}
	return { date, when: dayWhen(date, today), dishes, first };
}

// Null when `weeks` does not have the week of `today`.
export function railWeek(weeks: PlannedWeek[], today: string): { week: string; days: RailDay[] } | null {
	const current = weeks.find(({ week }) => week === isoWeek(today));
	return current ? { week: current.week, days: current.days.map((day) => railDay(day, today)) } : null;
}

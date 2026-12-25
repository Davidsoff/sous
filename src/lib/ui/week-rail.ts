import { isDinner } from '../cooklang/dinner';
import { recipeUrl } from './api';
import { cookUrl } from './links';
import { entryServings, weekOf, type CurrentWeeks, type PlannedDay } from './plan';
import { isChromeHidden, isWithin } from './shell';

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
	const dishesOfDay = hasDinner ? dinnerDishes : meals.flatMap((meal) => meal.entries);
	const dishes: RailDay['dishes'] = [];
	let first: RailDay['first'] = null;
	for (const { title, path, image, found, quantity, recipeServings } of dishesOfDay) {
		if (path === null || !found) {
			dishes.push({ title, href: null });
			continue;
		}
		dishes.push({ title, href: recipeUrl(path) });
		// Dinner servings are only for dinner (ADR 0011), and cook mode cannot scale a recipe without servings.
		const planned = hasDinner ? dinner.servings : entryServings(quantity, null);
		const servings = recipeServings === null ? null : planned;
		first ??= { title, image, servings, href: cookUrl(path, servings) };
	}
	return { date, when: dayWhen(date, today), dishes, first };
}

export function railWeek(weeks: CurrentWeeks['weeks'], today: string): { week: string; days: RailDay[] } | null {
	const current = weekOf(weeks, today);
	return current && { week: current.week, days: current.days.map((day) => railDay(day, today)) };
}

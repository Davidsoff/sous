import { addDays, isoWeek, toIsoDate, weekDates, weekdayName, weekStart } from '../../cooklang/calendar';
import { defined } from '../../cooklang/defined';
import { dinnerServings, resolveDinner } from '../../cooklang/dinner';
import type { MenuEntry } from '../../cooklang/menu';
import { quantityText } from '../../cooklang/quantity';
import { referenceAmount, type RecipeSize } from '../../cooklang/reference-amount';
import type { Quantity } from '../../cooklang/types';
import { baseName } from '../paths';
import type { RecipeStore } from '../store';
import { dishReferences, readWeekMenu } from './week-menu';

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

export async function readWeek(store: RecipeStore, week: string): Promise<WeekView> {
	const { file, menu, exists, problem } = await readWeekMenu(store, week);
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
export async function readCurrentWeeks(store: RecipeStore, now = new Date()): Promise<CurrentWeeks> {
	const dates = [-12, 14].map((hours) => toIsoDate(new Date(now.getTime() + hours * HOUR_MS)));
	const current = [...new Set(dates.map((date) => isoWeek(date)))];
	const weeks = await Promise.all(current.map((week) => readWeek(store, week)));
	const error = weeks.find(({ problem }) => problem !== null)?.problem ?? null;
	return { weeks: error === null ? weeks : [], error };
}

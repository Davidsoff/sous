// PROTOTYPE (sous-69f): throwaway code, do not merge.
// Question: does a look based on kitchen prep labels fit Sous? Three library layouts, in the real app, behind ?variant=A, B or C.
import { page } from '$app/state';
import type { WeekView } from '../server/services/plan';

import type { Proto as Prototype } from './variants';

export { VARIANTS, type Proto, type Variant } from './variants';

export function proto(): Prototype | null {
	return (page.data as { proto?: Prototype } | undefined)?.proto ?? null;
}

const CODES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function dayCode(date: string): string {
	return CODES[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? '';
}

export function daysBetween(from: string, to: string): number {
	return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

// The dates of this week on which a recipe is planned.
export function plannedOn(match: { path?: string; titles?: string[] }): string[] {
	const week = proto()?.week;
	return week
		? week.days
				.filter((day) =>
					day.meals.some((m) => m.entries.some((e) => (match.path ? e.path === match.path : match.titles?.includes(e.title))))
				)
				.map((day) => day.date)
		: [];
}

export function dishes(day: WeekView['days'][number]) {
	const dinner = day.meals.filter((m) => m.label?.toLowerCase() === 'dinner').flatMap((m) => m.entries);
	return dinner.length > 0 ? dinner : day.meals.flatMap((m) => m.entries);
}

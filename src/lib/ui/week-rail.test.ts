import { describe, expect, it } from 'vitest';
import { railWeek, railPlace } from './week-rail';

const servings = (value: number) => ({ value: { kind: 'number' as const, value }, unit: 'servings', scalable: true });

interface RecipeExtra {
	image?: string;
	found?: boolean;
	quantity?: ReturnType<typeof servings>;
	recipeServings?: null;
}

function recipe(path: string, extra: RecipeExtra = {}) {
	return { title: path, path, image: null, found: true, quantity: null, recipeServings: 4, ...extra };
}

const looseItem = { title: 'takeaway sushi', path: null, image: null, found: true, quantity: null, recipeServings: null };

type Entry = ReturnType<typeof recipe> | typeof looseItem;

function week(meals: Record<string, Entry[]>, dinner: number | null = 3) {
	const planned = Object.entries(meals).map(([label, entries]) => ({ label, entries }));
	const day = (date: string) => ({ date, dinner: { servings: dinner }, meals: date === '2026-12-24' ? planned : [] });
	return { week: '2026-W52', days: [day('2026-12-23'), day('2026-12-24'), day('2026-12-25')] };
}

function today(meals: Record<string, Entry[]>, dinner?: number | null) {
	return railWeek([week(meals, dinner)], '2026-12-24')?.days.at(1);
}

function titles(meals: Record<string, Entry[]>) {
	return today(meals)?.dishes.map((dish) => dish.title);
}

describe('railPlace', () => {
	it.each([
		['/', 'always'],
		['/recipes/Pasta', 'wide'],
		['/shopping', 'wide'],
		['/planning', 'wide'],
		['/plan', null],
		['/plan/2026-W52', null],
		['/cook/Pasta', null]
	])('on %s, shows the week rail: %s', (pathname, place) => {
		expect(railPlace(pathname)).toBe(place);
	});
});

describe('railWeek', () => {
	it('gives the days of the week of today, and nothing when Sous did not read that week', () => {
		const other = { ...week({}), week: '2026-W53' };
		expect(railWeek([other, week({})], '2026-12-24')).toEqual({
			week: '2026-W52',
			days: [
				{ date: '2026-12-23', when: 'past', dishes: [], first: null },
				{ date: '2026-12-24', when: 'today', dishes: [], first: null },
				{ date: '2026-12-25', when: 'later', dishes: [], first: null }
			]
		});
		expect(railWeek([other], '2026-12-24')).toBeNull();
	});

	it('shows only the dinner, or the other meals when there is no dinner', () => {
		expect(titles({ Lunch: [recipe('Toast')], ' dinner ': [recipe('Soup'), looseItem] })).toEqual(['Soup', 'takeaway sushi']);
		expect(titles({ Breakfast: [recipe('Oats')], Dinner: [], Lunch: [recipe('Toast')] })).toEqual(['Oats', 'Toast']);
	});

	it('links only a recipe that exists', () => {
		expect(today({ Dinner: [looseItem, recipe('Gone', { found: false }), recipe('Mains/Pea Soup')] })?.dishes).toEqual([
			{ title: 'takeaway sushi', href: null },
			{ title: 'Gone', href: null },
			{ title: 'Mains/Pea Soup', href: '/recipes/Mains/Pea%20Soup' }
		]);
	});

	it.each([
		[
			'the first recipe for the dinner servings',
			{ Dinner: [recipe('Soup', { image: '/a.jpg' }), recipe('Salad')] },
			3,
			'Soup',
			'/a.jpg',
			3
		],
		['a recipe after a loose item', { Dinner: [looseItem, recipe('Soup', { image: '/a.jpg' })] }, 5, 'Soup', '/a.jpg', 5],
		['a recipe after one that is gone', { Dinner: [recipe('Gone', { found: false }), recipe('Soup')] }, 3, 'Soup', null, 3],
		['a dinner without dinner servings', { Dinner: [recipe('Soup')] }, null, 'Soup', null, null],
		[
			'a recipe that cannot scale, because it has no servings',
			{ Dinner: [recipe('Soup', { recipeServings: null })] },
			3,
			'Soup',
			null,
			null
		],
		['a lunch with its own servings', { Lunch: [recipe('Soup', { quantity: servings(2) })] }, 3, 'Soup', null, 2],
		['a lunch without its own servings', { Lunch: [recipe('Soup')] }, 3, 'Soup', null, null]
	])('cooks today: %s', (_case, meals, dinner, title, image, count) => {
		const href = count === null ? '/cook/Soup' : `/cook/Soup?servings=${String(count)}`;
		expect(today(meals, dinner)?.first).toEqual({ title, image, servings: count, href });
	});

	it('has nothing to cook today without a recipe that exists', () => {
		expect(today({ Dinner: [looseItem, recipe('Gone', { found: false })] })?.first).toBeNull();
	});
});

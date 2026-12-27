import { describe, expect, it } from 'vitest';
import { railWeek, railPlace } from './week-rail';

interface RecipeExtra {
	image?: string;
	found?: boolean;
	cookServings?: number;
}

function recipe(path: string, extra: RecipeExtra = {}) {
	return { title: path, path, image: null, found: true, cookServings: null, ...extra };
}

const looseItem = { title: 'takeaway sushi', path: null, image: null, found: true, cookServings: null };

type Entry = ReturnType<typeof recipe> | typeof looseItem;

function week(meals: Record<string, Entry[]>) {
	const planned = Object.entries(meals).map(([label, entries]) => ({ label, entries }));
	const day = (date: string) => ({ date, meals: date === '2026-12-24' ? planned : [] });
	return { week: '2026-W52', days: [day('2026-12-23'), day('2026-12-24'), day('2026-12-25')] };
}

function today(meals: Record<string, Entry[]>) {
	return railWeek([week(meals)], '2026-12-24')?.days.at(1);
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
		['the first recipe', [recipe('Soup', { image: '/a.jpg', cookServings: 8 }), recipe('Salad')], '/a.jpg', 8],
		['a recipe after a loose item', [looseItem, recipe('Soup')], null, null],
		['a recipe after one that is gone', [recipe('Gone', { found: false }), recipe('Soup', { cookServings: 2 })], null, 2]
	])('cooks today, for the amount on the dish: %s', (_case, dishes, image, count) => {
		const href = count === null ? '/cook/Soup' : `/cook/Soup?servings=${String(count)}`;
		expect(today({ Dinner: dishes })?.first).toEqual({ title: 'Soup', image, servings: count, href });
	});

	it('has nothing to cook today without a recipe that exists', () => {
		expect(today({ Dinner: [looseItem, recipe('Gone', { found: false })] })?.first).toBeNull();
	});
});

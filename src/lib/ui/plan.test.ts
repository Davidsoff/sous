import { describe, expect, it } from 'vitest';
import { parseQuantity } from '../cooklang/quantity';
import {
	addMealBody,
	chosenLabel,
	currentWeek,
	CUSTOM_LABEL,
	dayText,
	dinnerServingsBody,
	dinnerText,
	entryAmount,
	entryServings,
	isPlanWeek,
	labelChoice,
	localIsoDate,
	longDay,
	mealHeading,
	mealLabels,
	moveBody,
	plannedCount,
	plannedDates,
	planUrl,
	recipeOptions,
	recipeMatches,
	removeBody,
	shortDate,
	shortDay,
	weekRange,
	type PlanRecipe
} from './plan';

function recipe(path: string, title: string, extra: Partial<PlanRecipe> = {}): PlanRecipe {
	return { path, title, folder: '', image: null, servings: null, tags: [], ingredients: [], ...extra };
}

function planned(...paths: (string | null)[]) {
	const dish = { title: 'Potato Gratin', image: null, found: true, quantity: null, recipeServings: 4 };
	const entries = paths.map((path) => ({ ...dish, path }));
	return {
		dinner: { servings: 3 },
		meals: [
			{ label: 'Lunch', entries: [] },
			{ label: 'Dinner', entries }
		]
	};
}

describe('dates and weeks', () => {
	it('uses the local calendar date', () => {
		expect(localIsoDate(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
		expect(localIsoDate(new Date(2026, 11, 31, 0, 5))).toBe('2026-12-31');
		expect(currentWeek(new Date(2026, 11, 4, 12))).toBe('2026-W49');
		expect(currentWeek(new Date(2027, 0, 1, 12))).toBe('2026-W53');
		expect(localIsoDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/v);
		expect(isPlanWeek(currentWeek())).toBe(true);
	});

	it('names weeks and their dates', () => {
		expect(planUrl('2026-W49')).toBe('/plan/2026-W49');
		expect(shortDate('2026-12-04')).toBe('4 Dec');
		expect(shortDate('2026-01-31')).toBe('31 Jan');
		expect(shortDay('2026-12-24')).toBe('Thu');
		expect([dayText('2026-12-24', 'day'), dayText('2026-12-24', 'date'), dayText('2026-12-24', 'month')]).toEqual([
			'Thu',
			'Thu 24',
			'Thu 24 Dec'
		]);
		expect(longDay('2026-12-24')).toBe('Thursday 24 December');
		expect(weekRange('2026-W50')).toBe('7–13 Dec 2026');
		expect(weekRange('2026-W49')).toBe('30 Nov – 6 Dec 2026');
		expect(weekRange('2026-W53')).toBe('28 Dec 2026 – 3 Jan 2027');
	});
});

describe('meal labels', () => {
	it('offers the common labels and the ones already used', () => {
		expect(mealLabels([])).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snack']);
		expect(mealLabels(['dinner', null, ' Brunch ', 'brunch', '', '  '])).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Brunch']);
		expect(mealLabels([' snack '])).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snack']);
	});

	it('heads meals without a label', () => {
		expect(mealHeading('Lunch')).toBe('Lunch');
		expect(mealHeading(null)).toBe('Meal');
		expect(mealHeading('  ')).toBe('Meal');
	});

	it('turns a choice into a label and back', () => {
		expect(chosenLabel('Lunch', 'ignored')).toBe('Lunch');
		expect(chosenLabel(CUSTOM_LABEL, ' Brunch ')).toBe('Brunch');
		expect(chosenLabel(CUSTOM_LABEL, '  ')).toBeNull();
		expect(chosenLabel(null, '')).toBeNull();
		expect(chosenLabel(' ', '')).toBeNull();
		const labels = mealLabels(['Brunch']);
		expect(labelChoice('lunch', labels)).toEqual({ choice: 'Lunch', custom: '' });
		expect(labelChoice('Brunch', labels)).toEqual({ choice: 'Brunch', custom: '' });
		expect(labelChoice(' Picnic ', labels)).toEqual({ choice: CUSTOM_LABEL, custom: 'Picnic' });
		expect(labelChoice(' lunch ', labels)).toEqual({ choice: 'Lunch', custom: '' });
		expect(labelChoice('tea', [' Tea '])).toEqual({ choice: ' Tea ', custom: '' });
		expect(labelChoice(null, labels)).toEqual({ choice: 'Dinner', custom: '' });
		expect(labelChoice(' ', labels)).toEqual({ choice: 'Dinner', custom: '' });
	});
});

describe('recipe options', () => {
	it('lists recipes by title with searchable keywords', () => {
		const options = recipeOptions([
			recipe('Soup', 'Tomato soup', { tags: ['quick'], ingredients: ['tomato'] }),
			recipe('Mains/Pasta', 'Pasta', { folder: 'Mains', ingredients: ['spaghetti'] })
		]);
		expect(options).toEqual([
			{ value: 'Mains/Pasta', label: 'Pasta', keywords: ['spaghetti', 'Mains'] },
			{ value: 'Soup', label: 'Tomato soup', keywords: ['quick', 'tomato'] }
		]);
	});

	it('tells recipes with the same title apart by folder', () => {
		const options = recipeOptions([
			recipe('Pasta', 'Pasta'),
			recipe('Italian/Pasta', 'pasta', { folder: 'Italian' }),
			recipe('Soup', 'Soup')
		]);
		expect(options.map((o) => o.label)).toEqual(['pasta (Italian)', 'Pasta (top folder)', 'Soup']);
	});

	it('keeps the options that match a search in the title or a keyword', () => {
		const options = recipeOptions([
			recipe('Soup', 'Tomato soup', { tags: ['Vegetarian'] }),
			recipe('Pasta', 'Pasta', { ingredients: ['crème fraîche'] }),
			recipe('Bread', 'Bread')
		]);
		const labels = (query: string, value: string | null = null) => recipeMatches(options, query, value).map((o) => o.label);
		expect(labels(' TOMATO ')).toEqual(['Tomato soup']);
		expect(labels('creme')).toEqual(['Pasta']);
		expect(labels('vegetarian', 'Bread')).toEqual(['Tomato soup']);
		expect(labels('rice')).toEqual([]);
		expect(labels(' ')).toEqual(['Bread', 'Pasta', 'Tomato soup']);
		expect(labels('Tomato soup', 'Soup')).toEqual(['Bread', 'Pasta', 'Tomato soup']);
	});
});

describe('servings and amounts', () => {
	it('works out how many a planned recipe serves', () => {
		expect(entryServings(null, 4)).toBe(4);
		expect(entryServings(null, null)).toBeNull();
		expect(entryServings(parseQuantity('6%servings'), 4)).toBe(6);
		expect(entryServings(parseQuantity('1%serving'), null)).toBe(1);
		expect(entryServings(parseQuantity('2'), 4)).toBe(8);
		expect(entryServings(parseQuantity('2'), null)).toBeNull();
		expect(entryServings(parseQuantity('1%l'), 4)).toBeNull();
		expect(entryServings(parseQuantity('some'), 4)).toBeNull();
	});

	it('describes amounts', () => {
		expect(entryAmount('recipe', parseQuantity('6%servings'), 4)).toBe('6 servings');
		expect(entryAmount('recipe', parseQuantity('1%servings'), 4)).toBe('1 serving');
		expect(entryAmount('recipe', null, 2)).toBe('2 servings');
		expect(entryAmount('recipe', null, null)).toBe('');
		expect(entryAmount('recipe', parseQuantity('2'), null)).toBe('× 2');
		expect(entryAmount('recipe', parseQuantity('1%l'), null)).toBe('1 l');
		expect(entryAmount('ingredient', parseQuantity('2%kg'), 4)).toBe('2 kg');
		expect(entryAmount('ingredient', null, 4)).toBe('');
	});
});

describe('request bodies', () => {
	it('adds a recipe with servings or a free item', () => {
		expect(addMealBody({ date: '2026-12-01', label: ' Dinner ', recipe: 'Mains/Pasta', name: 'x', servings: 4 })).toEqual({
			action: 'add',
			date: '2026-12-01',
			label: 'Dinner',
			path: 'Mains/Pasta',
			quantity: '4%servings'
		});
		expect(addMealBody({ date: '2026-12-01', label: '  ', recipe: 'Soup', name: '', servings: 3, baseServings: null })).toMatchObject({
			label: null,
			quantity: null
		});
		expect(addMealBody({ date: '2026-12-01', label: 'Lunch', recipe: 'Soup', name: '', servings: 3, baseServings: 2 })).toMatchObject({
			quantity: '3%servings'
		});
		expect(addMealBody({ date: '2026-12-01', label: null, recipe: 'Soup', name: '', servings: null })).toEqual({
			action: 'add',
			date: '2026-12-01',
			label: null,
			path: 'Soup',
			quantity: null
		});
		expect(addMealBody({ date: '2026-12-02', label: '', recipe: null, name: ' Leftovers ', servings: 3 })).toEqual({
			action: 'add',
			date: '2026-12-02',
			label: null,
			name: 'Leftovers'
		});
	});

	it('removes and moves an entry by its place', () => {
		const ref = { date: '2026-12-01', meal: 1, entry: 0 };
		expect(removeBody(ref)).toEqual({ action: 'remove', date: '2026-12-01', meal: 1, entry: 0 });
		expect(moveBody(ref, '2026-12-03', ' Lunch ')).toEqual({
			action: 'move',
			date: '2026-12-01',
			meal: 1,
			entry: 0,
			toDate: '2026-12-03',
			toLabel: 'Lunch'
		});
		expect(moveBody(ref, '2026-12-03', null)).toMatchObject({ toLabel: null });
		expect(moveBody(ref, '2026-12-03', ' ')).toMatchObject({ toLabel: null });
	});

	it('counts planned entries', () => {
		expect(plannedCount([])).toBe(0);
		expect(plannedCount([{ meals: [{ entries: [1, 2] }, { entries: [] }] }, { meals: [{ entries: [3] }] }])).toBe(3);
	});
});

describe('planned dates', () => {
	const weeks = [
		{
			week: '2026-W52',
			days: [
				{ date: '2026-12-21', ...planned('Mains/Potato Gratin') },
				{ date: '2026-12-22', ...planned('Sides/Potato Gratin', null) },
				{ date: '2026-12-24', ...planned(null, 'Mains/Potato Gratin') }
			]
		},
		{ week: '2026-W53', days: [{ date: '2026-12-28', ...planned('Mains/Potato Gratin') }] }
	];

	it.each([
		['2026-12-27', 'Mains/Potato Gratin', ['2026-12-21', '2026-12-24']],
		['2026-12-27', 'Sides/Potato Gratin', ['2026-12-22']],
		['2026-12-28', 'Mains/Potato Gratin', ['2026-12-28']],
		['2027-01-04', 'Mains/Potato Gratin', []]
	])('on %s, gives the days of the current week on which %s is planned', (today, path, dates) => {
		expect(plannedDates(weeks, today, path)).toEqual(dates);
	});
});

describe('dinner servings', () => {
	it('describes the dinner of a day', () => {
		expect(dinnerText({ servings: 3, changed: false })).toBe('Dinner for 3');
		expect(dinnerText({ servings: 6, changed: true })).toBe('Dinner for 6 (changed)');
		expect(dinnerText({ servings: null, changed: false })).toBe('Dinner as each recipe serves');
	});

	it('builds the request bodies', () => {
		expect(dinnerServingsBody('2026-W50', null, 3)).toEqual({ action: 'set-dinner-servings', week: '2026-W50', servings: 3 });
		expect(dinnerServingsBody('2026-W50', '2026-12-11', null)).toEqual({
			action: 'set-dinner-servings',
			week: '2026-W50',
			date: '2026-12-11',
			servings: null
		});
	});
});

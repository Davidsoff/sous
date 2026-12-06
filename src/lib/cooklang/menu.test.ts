import { describe, expect, it } from 'vitest';
import {
	addDays,
	addToMenu,
	isoWeek,
	joinFrontMatter,
	mealLabelProblem,
	menuRecipes,
	parseComponents,
	parseMenu,
	parseSectionHeader,
	removeFromMenu,
	serializeMenu,
	splitFrontMatter,
	stripComments,
	weekDates,
	weekdayName,
	weekStart,
	type Menu,
	type MenuEntry
} from './menu';
import { parseQuantity } from './quantity';

const cookcli = `---
servings: 2
---

==Saturday==

Breakfast: \\
- @oats{1%cup} with @milk{1/2%cup} and @honey{1%tbsp}

Lunch: \\
- @./lamb-chops{}

Dinner: \\
- @./Neapolitan Pizza{}

==Sunday==

Breakfast: \\
- @./Breakfast/Easy Pancakes{} with @maple syrup{2%tbsp}
`;

const conventions = `= Monday

@./mains/pasta carbonara{2} \\
@./sides/green salad{}

== Day 2 (2026-03-08) ==

@./mains/chicken stir fry{4%servings} -- dinner
[- a comment -]`;

describe('parseMenu', () => {
	it('reads the CookCLI example', () => {
		const menu = parseMenu(cookcli);
		expect(menu.meta).toEqual({ servings: 2 });
		expect(menu.days.map((d) => d.name)).toEqual(['Saturday', 'Sunday']);
		const [saturday, sunday] = menu.days;
		expect(saturday.meals.map((m) => m.label)).toEqual(['Breakfast', 'Lunch', 'Dinner']);
		expect(saturday.meals[0].entries).toEqual([
			{ kind: 'ingredient', name: 'oats', quantity: parseQuantity('1%cup') },
			{ kind: 'ingredient', name: 'milk', quantity: parseQuantity('1/2%cup') },
			{ kind: 'ingredient', name: 'honey', quantity: parseQuantity('1%tbsp') }
		]);
		expect(saturday.meals[1].entries).toEqual([{ kind: 'recipe', path: 'lamb-chops', quantity: null }]);
		expect(sunday.meals[0].entries[0]).toEqual({ kind: 'recipe', path: 'Breakfast/Easy Pancakes', quantity: null });
	});

	it('reads the conventions example with dates and comments', () => {
		const menu = parseMenu(conventions);
		expect(menu.days).toEqual([
			{
				name: 'Monday',
				date: null,
				meals: [
					{
						label: null,
						entries: [
							{ kind: 'recipe', path: 'mains/pasta carbonara', quantity: parseQuantity('2') },
							{ kind: 'recipe', path: 'sides/green salad', quantity: null }
						]
					}
				]
			},
			{
				name: 'Day 2',
				date: '2026-03-08',
				meals: [{ label: null, entries: [{ kind: 'recipe', path: 'mains/chicken stir fry', quantity: parseQuantity('4%servings') }] }]
			}
		]);
	});

	it('puts meals before any section into an unnamed day', () => {
		expect(parseMenu('Dinner: @./soup{}').days).toEqual([
			{ name: null, date: null, meals: [{ label: 'Dinner', entries: [{ kind: 'recipe', path: 'soup', quantity: null }] }] }
		]);
	});

	it('skips paragraphs with no components and no label', () => {
		expect(parseMenu('== Mon ==\n\nJust some text.\n').days[0].meals).toEqual([]);
	});

	it('reads meal names up to 100 characters', () => {
		expect(parseMenu(`${'A'.repeat(100)}: @rice`).days[0].meals[0].label).toBe('A'.repeat(100));
		expect(parseMenu(`${'A'.repeat(101)}: @rice`).days[0].meals[0].label).toBeNull();
	});

	it('trims meal labels', () => {
		expect(parseMenu('Dinner : @rice').days[0].meals[0].label).toBe('Dinner');
	});

	it('ends a meal at a section header or a line with only spaces', () => {
		expect(parseMenu('@a\n== Mon ==\n@b\n  \n@c').days).toEqual([
			{ name: null, date: null, meals: [{ label: null, entries: [{ kind: 'ingredient', name: 'a', quantity: null }] }] },
			{
				name: 'Mon',
				date: null,
				meals: [
					{ label: null, entries: [{ kind: 'ingredient', name: 'b', quantity: null }] },
					{ label: null, entries: [{ kind: 'ingredient', name: 'c', quantity: null }] }
				]
			}
		]);
	});

	it('keeps the lines of a meal apart and removes a backslash only at the end of a line', () => {
		const [meal] = parseMenu('@salt\\\n@pepper\\  \nand @basil\n@a\\b').days[0].meals;
		expect(meal.entries.map((entry) => (entry.kind === 'ingredient' ? entry.name : entry.path))).toEqual(['salt', 'pepper', 'basil', 'a\\b']);
	});

	it('keeps labelled meals without entries', () => {
		expect(parseMenu('== Mon ==\nDinner: eat out').days[0].meals).toEqual([{ label: 'Dinner', entries: [] }]);
	});
});

describe('parseComponents', () => {
	it('reads single words, trailing punctuation and optional markers', () => {
		expect(parseComponents('Use @salt, @?pepper and @./Risotto.')).toEqual([
			{ kind: 'ingredient', name: 'salt', quantity: null },
			{ kind: 'ingredient', name: 'pepper', quantity: null },
			{ kind: 'recipe', path: 'Risotto', quantity: null }
		]);
	});
	it('skips empty names', () => {
		expect(parseComponents('@{2}')).toEqual([]);
		expect(parseComponents('@ {2} @...')).toEqual([]);
	});
	it('trims names and removes all trailing punctuation', () => {
		expect(parseComponents('@./Pasta {2} (@salt).')).toEqual([
			{ kind: 'recipe', path: 'Pasta', quantity: parseQuantity('2') },
			{ kind: 'ingredient', name: 'salt', quantity: null }
		]);
	});
});

describe('parseSectionHeader', () => {
	it.each([
		['= Monday', { name: 'Monday', date: null }],
		['== Monday (2026-12-07) ==', { name: 'Monday', date: '2026-12-07' }],
		['==2026-12-07==', { name: null, date: '2026-12-07' }],
		['== Monday ( 2026-12-07 ) ==', { name: 'Monday', date: '2026-12-07' }],
		['===', { name: null, date: null }]
	])('%s', (line, expected) => {
		expect(parseSectionHeader(line)).toEqual(expected);
	});
	it('ignores other lines', () => {
		expect(parseSectionHeader('Dinner: x')).toBeNull();
		expect(parseSectionHeader('Dinner == x')).toBeNull();
	});
});

describe('front matter', () => {
	it('splits and joins', () => {
		expect(splitFrontMatter('---\na: 1\n---\nbody')).toEqual({ meta: { a: 1 }, body: 'body' });
		expect(splitFrontMatter('body')).toEqual({ meta: {}, body: 'body' });
		expect(splitFrontMatter('---\n- a\n---\nbody')).toEqual({ meta: {}, body: 'body' });
		expect(splitFrontMatter('---\na: [\n---\nbody')).toEqual({ meta: {}, body: 'body' });
		expect(splitFrontMatter('---\n~\n---\nbody')).toEqual({ meta: {}, body: 'body' });
		expect(splitFrontMatter('---\nhello\n---\nbody')).toEqual({ meta: {}, body: 'body' });
		expect(splitFrontMatter('---  \na: 1\n---')).toEqual({ meta: { a: 1 }, body: '' });
		expect(splitFrontMatter('intro\n---\na: 1\n---\n')).toEqual({ meta: {}, body: 'intro\n---\na: 1\n---\n' });
		expect(joinFrontMatter({ a: undefined }, 'body')).toBe('body');
		expect(joinFrontMatter({ a: 1, b: null, c: '' }, '\n\nbody')).toBe('---\na: 1\n---\n\nbody');
		expect(joinFrontMatter({}, 'body')).toBe('body');
	});
	it('strips comments', () => {
		expect(stripComments('a -- b\n[- c\n -]d')).toBe('a \nd');
	});
});

describe('serializeMenu', () => {
	it('keeps every accepted meal name through a round trip', () => {
		const rice: MenuEntry = { kind: 'ingredient', name: 'Rice', quantity: null };
		for (const label of ['A'.repeat(60), 'A'.repeat(61), 'A'.repeat(100), 'Pre-dinner', 'Tea & cake (late)', 'Brunch #2']) {
			expect(mealLabelProblem(label), label).toBeNull();
			const menu: Menu = { meta: {}, days: [{ name: 'Monday', date: '2026-11-30', meals: [{ label, entries: [rice] }] }] };
			expect(parseMenu(serializeMenu(menu)).days[0].meals, label).toEqual([{ label, entries: [rice] }]);
		}
	});

	it('names the problem with a meal name the file cannot keep', () => {
		expect(mealLabelProblem(null)).toBeNull();
		expect(mealLabelProblem('  ')).toBeNull();
		expect(mealLabelProblem(` ${'A'.repeat(100)} `)).toBeNull();
		expect(mealLabelProblem('A'.repeat(101))).toBe('The meal name is longer than 100 characters.');
		expect(mealLabelProblem('Tea\nlate')).toBe('The meal name must be one line of text.');
		expect(mealLabelProblem('Tea\tlate')).toBe('The meal name must be one line of text.');
		expect(mealLabelProblem('Tea\u007flate')).toBe('The meal name must be one line of text.');
		expect(mealLabelProblem('Tea: late')).toBe('The meal name cannot contain @ or :.');
		expect(mealLabelProblem('Tea @ home')).toBe('The meal name cannot contain @ or :.');
		expect(mealLabelProblem('= Tea')).toBe('The meal name cannot start with = or -.');
		expect(mealLabelProblem('- Tea')).toBe('The meal name cannot start with = or -.');
		for (const label of ['Tea -- late', 'Tea [- late', 'Tea -] late']) expect(mealLabelProblem(label)).toBe('The meal name cannot contain --, [- or -].');
	});

	it('writes days, labels and entries', () => {
		const menu: Menu = {
			meta: { title: 'Week' },
			days: [
				{
					name: 'Monday',
					date: '2026-12-07',
					meals: [
						{ label: 'Dinner', entries: [{ kind: 'recipe', path: 'Mains/Pasta', quantity: parseQuantity('4%servings') }, { kind: 'ingredient', name: 'bread', quantity: null }] },
						{ label: null, entries: [{ kind: 'recipe', path: 'Soup', quantity: null }] }
					]
				}
			]
		};
		const text = serializeMenu(menu);
		expect(text).toBe('---\ntitle: Week\n---\n\n== Monday (2026-12-07) ==\n\nDinner: @./Mains/Pasta{4%servings}, @bread{}\n\n@./Soup{}\n');
		expect(parseMenu(text)).toEqual(menu);
	});

	it('writes untitled days and empty meals', () => {
		const menu: Menu = { meta: {}, days: [{ name: null, date: null, meals: [{ label: 'Lunch', entries: [] }] }] };
		expect(serializeMenu(menu)).toBe('Lunch:\n');
		expect(serializeMenu({ meta: {}, days: [{ name: null, date: '2026-01-01', meals: [] }] })).toBe('== (2026-01-01) ==\n');
	});
});

describe('dates and weeks', () => {
	it('computes ISO weeks', () => {
		expect(isoWeek('2026-12-04')).toBe('2026-W49');
		expect(isoWeek('2021-01-03')).toBe('2020-W53');
		expect(isoWeek('2024-12-30')).toBe('2025-W01');
		expect(isoWeek('2026-01-01')).toBe('2026-W01');
	});
	it('finds week starts and dates', () => {
		expect(weekStart('2026-W49')).toBe('2026-11-30');
		expect(weekStart('2020-W53')).toBe('2020-12-28');
		expect(weekDates('2026-W49')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
		expect(() => weekStart('2026-49')).toThrow('Invalid week');
		expect(() => weekStart('x2026-W49')).toThrow('Invalid week');
		expect(() => weekStart('2026-W490')).toThrow('Invalid week');
	});
	it('names weekdays and adds days', () => {
		expect(weekdayName('2026-11-30')).toBe('Monday');
		expect(weekdayName('2026-12-06')).toBe('Sunday');
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
	});
});

describe('editing', () => {
	const pasta = { kind: 'recipe' as const, path: 'Pasta', quantity: parseQuantity('2%servings') };
	const soup = { kind: 'recipe' as const, path: 'Soup', quantity: null };

	it('adds days in date order and reuses meals', () => {
		let menu: Menu = { meta: {}, days: [] };
		menu = addToMenu(menu, '2026-12-03', 'Dinner', pasta);
		menu = addToMenu(menu, '2026-12-01', 'Dinner', soup);
		menu = addToMenu(menu, '2026-12-03', 'dinner', soup);
		menu = addToMenu(menu, '2026-12-03', null, soup);
		menu = addToMenu(menu, '2026-12-05', 'Lunch', soup);
		expect(menu.days.map((d) => [d.name, d.date])).toEqual([
			['Tuesday', '2026-12-01'],
			['Thursday', '2026-12-03'],
			['Saturday', '2026-12-05']
		]);
		expect(menu.days[1].meals).toEqual([
			{ label: 'Dinner', entries: [pasta, soup] },
			{ label: null, entries: [soup] }
		]);
	});

	it('adds a dated day after days without a date', () => {
		const menu: Menu = { meta: {}, days: [{ name: 'Ideas', date: null, meals: [{ label: null, entries: [pasta] }] }] };
		expect(addToMenu(menu, '2026-12-01', null, soup).days.map((d) => d.name)).toEqual(['Ideas', 'Tuesday']);
	});

	it('matches meal names with other spaces and case, and the meal without a name', () => {
		let menu: Menu = { meta: {}, days: [{ name: 'Monday', date: '2026-11-30', meals: [{ label: null, entries: [pasta] }] }] };
		menu = addToMenu(menu, '2026-11-30', null, soup);
		menu = addToMenu(menu, '2026-11-30', ' Dinner ', pasta);
		menu = addToMenu(menu, '2026-11-30', 'dinner', soup);
		menu = addToMenu(menu, '2026-11-30', '  DINNER', pasta);
		expect(menu.days[0].meals).toEqual([
			{ label: null, entries: [pasta, soup] },
			{ label: ' Dinner ', entries: [pasta, soup, pasta] }
		]);
	});

	it('does not change the input', () => {
		const menu: Menu = { meta: {}, days: [{ name: 'Monday', date: '2026-11-30', meals: [{ label: 'Dinner', entries: [pasta] }] }] };
		addToMenu(menu, '2026-11-30', 'Dinner', soup);
		expect(menu.days[0].meals[0].entries).toEqual([pasta]);
	});

	it('removes entries, then empty meals and days', () => {
		let menu: Menu = { meta: {}, days: [] };
		menu = addToMenu(menu, '2026-12-01', 'Dinner', pasta);
		menu = addToMenu(menu, '2026-12-01', 'Dinner', soup);
		menu = addToMenu(menu, '2026-12-02', 'Dinner', soup);
		menu = removeFromMenu(menu, '2026-12-01', 0, 0);
		expect(menu.days[0].meals[0].entries).toEqual([soup]);
		expect(menu.days[1].meals[0].entries).toEqual([soup]);
		menu = removeFromMenu(menu, '2026-12-01', 0, 0);
		expect(menu.days.map((d) => d.date)).toEqual(['2026-12-02']);
	});

	it('lists recipes', () => {
		expect(menuRecipes(parseMenu(cookcli)).map((r) => r.path)).toEqual(['lamb-chops', 'Neapolitan Pizza', 'Breakfast/Easy Pancakes']);
	});
});

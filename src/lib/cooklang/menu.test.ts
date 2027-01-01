import { describe, expect, it } from 'vitest';
import { LONG, expectLinear } from '../../test/linear';
import { mealLabelProblem, menuRecipes, parseMenu, parseSectionHeader, stripComments, type MenuEntry } from './menu';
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
	it('reads trimmed meal labels up to 100 characters, also without entries, in linear time', () => {
		expect(
			parseMenu(`${'A'.repeat(100)}: @rice`)
				.days.at(0)!
				.meals.at(0)!.label
		).toBe('A'.repeat(100));
		expect(
			parseMenu(`${'A'.repeat(101)}: @rice`)
				.days.at(0)!
				.meals.at(0)!.label
		).toBeNull();
		expect(parseMenu('Dinner : @rice').days.at(0)!.meals.at(0)!.label).toBe('Dinner');
		expect(parseMenu('== Mon ==\nDinner: eat out').days.at(0)!.meals).toEqual([{ label: 'Dinner', entries: [] }]);
		expect(parseMenu('-: @a').days.at(0)!.meals).toEqual([{ label: '-', entries: [{ kind: 'ingredient', name: 'a', quantity: null }] }]);
		expect(parseMenu(' - Lunch: @a').days.at(0)!.meals.at(0)!.label).toBe('Lunch');
		expect(parseMenu('-\n x: @a').days.at(0)!.meals.at(0)!.label).toBe('x');
		expect(parseMenu('x\n :').days).toEqual([]);
		expect(parseMenu(' :').days.at(0)!.meals).toEqual([{ label: '', entries: [] }]);
		expect(parseMenu('a@b: @c').days.at(0)!.meals.at(0)!.label).toBeNull();
		expect(parseMenu(':@c').days.at(0)!.meals.at(0)!.label).toBeNull();
		expectLinear((n) => parseMenu(`-${' '.repeat(n)}x`));
	});

	it('reads the CookCLI and the conventions examples, ends a meal at a section header or a line with only spaces, and skips paragraphs with no components and no label', () => {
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
		const menu = parseMenu(cookcli);
		expect(menu.meta).toEqual({ servings: 2 });
		expect(menu.days.map((d) => d.name)).toEqual(['Saturday', 'Sunday']);
		const saturday = menu.days.at(0)!;
		const sunday = menu.days.at(1)!;
		expect(saturday.meals.map((m) => m.label)).toEqual(['Breakfast', 'Lunch', 'Dinner']);
		expect(saturday.meals.at(0)!.entries).toEqual([
			{ kind: 'ingredient', name: 'oats', quantity: parseQuantity('1%cup') },
			{ kind: 'ingredient', name: 'milk', quantity: parseQuantity('1/2%cup') },
			{ kind: 'ingredient', name: 'honey', quantity: parseQuantity('1%tbsp') }
		]);
		expect(saturday.meals.at(1)!.entries).toEqual([{ kind: 'recipe', path: 'lamb-chops', quantity: null }]);
		expect(sunday.meals.at(0)!.entries[0]).toEqual({ kind: 'recipe', path: 'Breakfast/Easy Pancakes', quantity: null });
		expect(parseMenu(conventions).days).toEqual([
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
		expect(parseMenu('Dinner: @./soup{}').days).toEqual([
			{ name: null, date: null, meals: [{ label: 'Dinner', entries: [{ kind: 'recipe', path: 'soup', quantity: null }] }] }
		]);
		expect(parseMenu('== Mon ==\n\nJust some text.\n').days.at(0)!.meals).toEqual([]);
	});

	it('keeps the lines of a meal apart and removes a backslash only at the end of a line', () => {
		const meal = parseMenu('@salt\\\n@pepper\\  \nand @basil\n@a\\b').days.at(0)!.meals.at(0)!;
		expect(meal.entries.map((entry) => (entry.kind === 'ingredient' ? entry.name : entry.path))).toEqual([
			'salt',
			'pepper',
			'basil',
			'a\\b'
		]);
	});
});

const dishesIn = (text: string): MenuEntry[] => parseMenu(text).days.flatMap((day) => day.meals.flatMap((meal) => meal.entries));

it('reads names, quantities, optional markers and trailing punctuation, skips empty names, in linear time', () => {
	expect(dishesIn('Use @salt, @?pepper and @./Risotto.')).toEqual([
		{ kind: 'ingredient', name: 'salt', quantity: null },
		{ kind: 'ingredient', name: 'pepper', quantity: null },
		{ kind: 'recipe', path: 'Risotto', quantity: null }
	]);
	expect(dishesIn('@./Pasta {2} (@salt).')).toEqual([
		{ kind: 'recipe', path: 'Pasta', quantity: parseQuantity('2') },
		{ kind: 'ingredient', name: 'salt', quantity: null }
	]);
	expect(dishesIn('@ ./Soup{}')).toEqual([{ kind: 'recipe', path: 'Soup', quantity: null }]);
	expect(dishesIn('@{2}')).toEqual([]);
	expect(dishesIn('@ {2} @...')).toEqual([]);
	expectLinear((n) => dishesIn(`@a${'!'.repeat(n)}x`));
});

it('parseSectionHeader reads the name and the date of a section header, else null, in linear time', () => {
	for (const [line, expected] of [
		['= Monday', { name: 'Monday', date: null }],
		['== Monday (2026-12-07) ==', { name: 'Monday', date: '2026-12-07' }],
		['==2026-12-07==', { name: null, date: '2026-12-07' }],
		['== Monday ( 2026-12-07 ) ==', { name: 'Monday', date: '2026-12-07' }],
		['== Monday (2026-12-07 ==', { name: 'Monday', date: '2026-12-07' }],
		['== a=b ==', { name: 'a=b', date: null }],
		['===', { name: null, date: null }],
		['=\u{2028} Monday ==\u{2028}', { name: 'Monday', date: null }],
		['  == Monday ==', { name: 'Monday', date: null }],
		['== Monday \u{2028} ==', { name: 'Monday', date: null }],
		['== Week (one) (2026-12-07) ==', { name: 'Week (one)', date: '2026-12-07' }],
		['== Day 2026-12-07 A) ==', { name: 'DayA)', date: '2026-12-07' }],
		['Dinner: x', null],
		['Dinner == x', null],
		['== a\u{2028}b ==', null]
	] as const) {
		expect(parseSectionHeader(line), line).toEqual(expected);
	}
	expectLinear((n) => parseSectionHeader(`=${' '.repeat(n)}\u{2028}x`));
	expectLinear((n) => parseSectionHeader(`=${'='.repeat(n)}\u{2028}x`));
	expectLinear((n) => parseSectionHeader(`== (${' '.repeat(n)}x ==`));
});

it('strips comments, and keeps an unclosed block comment, in linear time', () => {
	expect(stripComments('a -- b\n[- c\n -]d')).toBe('a \nd');
	expect(stripComments('a[-b-]c[-d')).toBe('ac[-d');
	expect(stripComments('[-]x-]')).toBe('');
	expect(stripComments('[-[-a-]b')).toBe('b');
	expect(stripComments('[-'.repeat(LONG / 2))).toBe('[-'.repeat(LONG / 2));
	expectLinear((n) => stripComments('[-'.repeat(n / 2)));
});

it('gives a date to each day of the week that a user wrote as a weekday only', () => {
	const text = '== monday ==\n\n== Feast day ==\n\n== (2026-12-02) ==\n\n===\n\n== Sunday (2026-01-01) ==\n';
	expect(parseMenu(text, '2026-W49').days.map((day) => [day.name, day.date])).toEqual([
		['Monday', '2026-11-30'],
		['Feast day', null],
		[null, '2026-12-02'],
		[null, null],
		['Sunday', '2026-01-01']
	]);
});

it('names the problem with a meal name', () => {
	expect(mealLabelProblem(null)).toBeNull();
	expect(mealLabelProblem('  ')).toBeNull();
	expect(mealLabelProblem(` ${'A'.repeat(100)} `)).toBeNull();
	expect(mealLabelProblem('A'.repeat(101))).toBe('The meal name is longer than 100 characters.');
	expect(mealLabelProblem('Tea\nlate')).toBe('The meal name must be one line of text.');
	expect(mealLabelProblem('Tea\tlate')).toBe('The meal name must be one line of text.');
	expect(mealLabelProblem('Tea\u{7F}late')).toBe('The meal name must be one line of text.');
	expect(mealLabelProblem('Tea: late')).toBe('The meal name cannot contain @ or :.');
	expect(mealLabelProblem('Tea @ home')).toBe('The meal name cannot contain @ or :.');
	expect(mealLabelProblem('= Tea')).toBe('The meal name cannot start with = or -.');
	expect(mealLabelProblem('- Tea')).toBe('The meal name cannot start with = or -.');
	for (const label of ['Tea -- late', 'Tea [- late', 'Tea -] late'])
		expect(mealLabelProblem(label)).toBe('The meal name cannot contain --, [- or -].');
});

it('lists recipes', () => {
	expect(menuRecipes(parseMenu(cookcli)).map((r) => r.path)).toEqual(['lamb-chops', 'Neapolitan Pizza', 'Breakfast/Easy Pancakes']);
});

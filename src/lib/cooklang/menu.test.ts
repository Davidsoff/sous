import { describe, expect, it } from 'vitest';
import {
	addToMenu,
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
		expect(parseMenu('== Mon ==\n\nJust some text.\n').days.at(0)!.meals).toEqual([]);
	});

	it('reads meal names up to 100 characters', () => {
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
	});

	it('trims meal labels', () => {
		expect(parseMenu('Dinner : @rice').days.at(0)!.meals.at(0)!.label).toBe('Dinner');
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
		const meal = parseMenu('@salt\\\n@pepper\\  \nand @basil\n@a\\b').days.at(0)!.meals.at(0)!;
		expect(meal.entries.map((entry) => (entry.kind === 'ingredient' ? entry.name : entry.path))).toEqual([
			'salt',
			'pepper',
			'basil',
			'a\\b'
		]);
	});

	it('keeps labelled meals without entries', () => {
		expect(parseMenu('== Mon ==\nDinner: eat out').days.at(0)!.meals).toEqual([{ label: 'Dinner', entries: [] }]);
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
			expect(parseMenu(serializeMenu(menu)).days.at(0)!.meals, label).toEqual([{ label, entries: [rice] }]);
		}
	});

	it('names the problem with a meal name the file cannot keep', () => {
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

	it('writes days, labels and entries', () => {
		const menu: Menu = {
			meta: { title: 'Week' },
			days: [
				{
					name: 'Monday',
					date: '2026-12-07',
					meals: [
						{
							label: 'Dinner',
							entries: [
								{ kind: 'recipe', path: 'Mains/Pasta', quantity: parseQuantity('4%servings') },
								{ kind: 'ingredient', name: 'bread', quantity: null }
							]
						},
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
		expect(menu.days.at(1)!.meals).toEqual([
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
		expect(menu.days.at(0)!.meals).toEqual([
			{ label: null, entries: [pasta, soup] },
			{ label: ' Dinner ', entries: [pasta, soup, pasta] }
		]);
	});

	it('does not change the input', () => {
		const menu: Menu = { meta: {}, days: [{ name: 'Monday', date: '2026-11-30', meals: [{ label: 'Dinner', entries: [pasta] }] }] };
		addToMenu(menu, '2026-11-30', 'Dinner', soup);
		expect(menu.days.at(0)!.meals.at(0)!.entries).toEqual([pasta]);
	});

	it('removes entries, then empty meals and days', () => {
		let menu: Menu = { meta: {}, days: [] };
		menu = addToMenu(menu, '2026-12-01', 'Dinner', pasta);
		menu = addToMenu(menu, '2026-12-01', 'Dinner', soup);
		menu = addToMenu(menu, '2026-12-02', 'Dinner', soup);
		menu = removeFromMenu(menu, '2026-12-01', 0, 0);
		expect(menu.days.at(0)!.meals.at(0)!.entries).toEqual([soup]);
		expect(menu.days.at(1)!.meals.at(0)!.entries).toEqual([soup]);
		menu = removeFromMenu(menu, '2026-12-01', 0, 0);
		expect(menu.days.map((d) => d.date)).toEqual(['2026-12-02']);
	});

	it('lists recipes', () => {
		expect(menuRecipes(parseMenu(cookcli)).map((r) => r.path)).toEqual(['lamb-chops', 'Neapolitan Pizza', 'Breakfast/Easy Pancakes']);
	});
});

const LONG = 50_000;

const isFast = (run: () => unknown): boolean => {
	const start = performance.now();
	run();
	return performance.now() - start < 100;
};

describe('stripComments on long input', () => {
	it('stays linear when a block comment never closes', () => {
		const time = (n: number) => {
			const start = performance.now();
			stripComments('[-'.repeat(n));
			return performance.now() - start;
		};
		time(1000);
		const small = Math.max(time(LONG / 20), 1);
		expect(time(LONG / 2)).toBeLessThan(small * 40 + 50);
		expect(stripComments('[-'.repeat(LONG / 2))).toBe('[-'.repeat(LONG / 2));
	});

	it('keeps an unclosed comment and removes the closed ones', () => {
		expect(stripComments('a[-b-]c[-d')).toBe('ac[-d');
		expect(stripComments('[-]x-]')).toBe('');
		expect(stripComments('[-[-a-]b')).toBe('b');
	});
});

describe('labels, headers and line breaks', () => {
	it('reads labels like the old pattern', () => {
		expect(parseMenu('-: @a').days.at(0)!.meals).toEqual([{ label: '-', entries: [{ kind: 'ingredient', name: 'a', quantity: null }] }]);
		expect(parseMenu(' - Lunch: @a').days.at(0)!.meals.at(0)!.label).toBe('Lunch');
		expect(parseMenu('x\n :').days).toEqual([]);
		expect(parseMenu(' :').days.at(0)!.meals).toEqual([{ label: '', entries: [] }]);
		expect(parseMenu('a@b: @c').days.at(0)!.meals.at(0)!.label).toBeNull();
		expect(parseMenu(':@c').days.at(0)!.meals.at(0)!.label).toBeNull();
	});
	it('reads a header only when the name has no line break', () => {
		expect(parseSectionHeader('== a\u{2028}b ==')).toBeNull();
		expect(parseSectionHeader('=\u{2028} Monday ==\u{2028}')).toEqual({ name: 'Monday', date: null });
		expect(parseSectionHeader('== Monday ( 2026-12-07 ) ==')).toEqual({ name: 'Monday', date: '2026-12-07' });
		expect(parseSectionHeader('== Monday (2026-12-07 ==')).toEqual({ name: 'Monday', date: '2026-12-07' });
	});
});

describe('linear time on long lines', () => {
	it('reads components, labels and headers', () => {
		expect(isFast(() => parseComponents(`@a${'!'.repeat(LONG)}x`))).toBe(true);
		expect(isFast(() => parseMenu(`-${' '.repeat(LONG)}x`))).toBe(true);
		expect(isFast(() => parseSectionHeader(`=${' '.repeat(LONG)}\u{2028}x`))).toBe(true);
		expect(isFast(() => parseSectionHeader(`=${'='.repeat(LONG)}\u{2028}x`))).toBe(true);
		expect(isFast(() => parseSectionHeader(`== (${' '.repeat(LONG)}x ==`))).toBe(true);
	});
});

describe('more labels and headers', () => {
	it('reads a label on the line after a dash', () => {
		expect(parseMenu('-\n x: @a').days.at(0)!.meals.at(0)!.label).toBe('x');
	});
	it('reads headers with white space around them', () => {
		expect(parseSectionHeader('  == Monday ==')).toEqual({ name: 'Monday', date: null });
		expect(parseSectionHeader('== Monday \u{2028} ==')).toEqual({ name: 'Monday', date: null });
	});
	it('removes only the parentheses around the date', () => {
		expect(parseSectionHeader('== Week (one) (2026-12-07) ==')).toEqual({ name: 'Week (one)', date: '2026-12-07' });
		expect(parseSectionHeader('== Day 2026-12-07 A) ==')).toEqual({ name: 'DayA)', date: '2026-12-07' });
	});
});

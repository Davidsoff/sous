import { expect, it } from 'vitest';
import { expectLinear } from '../../test/linear';
import { addDish, applyDinnerServings, emptyWeekMenu, removeDish, setServings } from './menu-edit';
import { parseMenu, type MenuEntry } from './menu';

const WEEK = '2026-W49';
const FRIDAY = '2026-12-04';
const rice: MenuEntry = { kind: 'ingredient', name: 'rice', quantity: null };

// Other days with text that an edit must keep, and that looks like dishes and headings.
const above = '---\ntitle:   Week # ours\n---\n== Monday ==\n@tea  -- @coffee{}\n\n\n';
const below = '== Party ==\n[- == Friday ==\n@cake{} -]\n> Grandma visits\nLunch: @./Pie {2} \\\n';
const inWeek = (friday: string) => above + friday + below;
const onFriday = (text: string) => inWeek(`== Friday ==\n${text}\n\n`);
const atEnd = (text: string) => `== Friday ==\n${text}`;
const onWindows = (text: string) => onFriday(text).replaceAll('\n', '\r\n');

it('makes the text of a new week menu', () => {
	expect(emptyWeekMenu(WEEK, null)).toBe('---\ntitle: Week 49, 2026\n---\n\n');
	expect(emptyWeekMenu(WEEK, 4)).toBe('---\ntitle: Week 49, 2026\ndinner servings: 4\n---\n\n');
});

it.each([
	['behind the text on the line', 'Dinner: @./Stew{} with bread', 'Dinner: @./Stew{} with bread, @rice{}'],
	['before a backslash', 'dinner : @./Stew \\ ', 'dinner : @./Stew, @rice{} \\ '],
	['before a comment, on the line of the last dish', 'Dinner: @a\n@b\n@d -- @c\n> note', 'Dinner: @a\n@b\n@d, @rice{} -- @c\n> note'],
	['behind a comma', 'Dinner: @a,', 'Dinner: @a, @rice{}'],
	['in a meal without a dish', 'Dinner: \\\n> note', 'Dinner: @rice{} \\\n> note'],
	['in a meal with only text', 'Dinner: with bread', 'Dinner: with bread, @rice{}'],
	['in a new meal below the text', 'Lunch: @a  \n\n-- note', 'Lunch: @a  \n\n-- note\n\nDinner: @rice{}'],
	['in a new meal behind the spaces of a line', 'Lunch: @a  ', 'Lunch: @a  \n\nDinner: @rice{}']
])('adds a dish %s, and removes it again', (_case, before, after) => {
	const added = addDish(onFriday(before), WEEK, { date: FRIDAY, label: 'Dinner' }, rice);
	expect(added).toBe(onFriday(after));
	expect(addDish(onWindows(before), WEEK, { date: FRIDAY, label: 'Dinner' }, rice)).toBe(onWindows(after));
	const dishes = parseMenu(added, WEEK)
		.days.filter((day) => day.date === FRIDAY)
		.flatMap((day) => day.meals.flatMap((meal) => meal.entries));
	const index = dishes.findIndex((entry) => entry.kind === 'ingredient' && entry.name === 'rice');
	if (before.includes('@')) expect(removeDish(added, WEEK, { date: FRIDAY, index })).toBe(onFriday(before.replace('@a,', '@a')));
});

it.each([
	['before a later day', '@x\n== Saturday ==\n@a\n', '@x\n== Friday (2026-12-04) ==\n\n@rice{}\n\n== Saturday ==\n@a\n'],
	['behind the last day', '== Party ==\n@a\n', '== Party ==\n@a\n\n== Friday (2026-12-04) ==\n\n@rice{}\n'],
	['behind an empty line', '== Party ==\r\n@a\r\n\r\n', '== Party ==\r\n@a\r\n\r\n== Friday (2026-12-04) ==\r\n\r\n@rice{}\r\n'],
	['behind a line without an end', 'text', 'text\n\n== Friday (2026-12-04) ==\n\n@rice{}\n'],
	['in an empty file', '', '== Friday (2026-12-04) ==\n\n@rice{}\n']
])('adds a day %s, and removes it again', (_case, before, after) => {
	expect(addDish(before, WEEK, { date: FRIDAY, label: null }, rice)).toBe(after);
	expect(removeDish(after, WEEK, { date: FRIDAY, index: 0 }).trimEnd()).toBe(before.trimEnd());
});

it('adds a dish without a meal name to the meal without a name', () => {
	const added = addDish('== Friday ==\nLunch: @a\n\n@b\n', WEEK, { date: FRIDAY, label: null }, rice);
	expect(added).toBe('== Friday ==\nLunch: @a\n\n@b, @rice{}\n');
});

it('keeps the name of a new meal', () => {
	for (const label of ['A'.repeat(100), 'Pre-dinner', 'Tea & cake (late)', 'Brunch #2']) {
		const { days } = parseMenu(addDish('', WEEK, { date: FRIDAY, label }, rice));
		expect(days.at(0)!.meals, label).toEqual([{ label, entries: [rice] }]);
	}
});

it.each([
	['and keeps the text behind it', 0, 'Dinner: @./Stew{} with fresh bread, @rice{200%g}', 'Dinner: with fresh bread, @rice{200%g}'],
	['with the comma behind it', 1, '@a{}, @b{}, @c{}', '@a{}, @c{}'],
	['with the comma before it', 1, '@a{}, @b{}', '@a{}'],
	['with the comma before it and text behind it', 1, '@a{}, @b{} with bread', '@a{} with bread'],
	['without braces', 0, 'Dinner: @./Stew, @rice.', 'Dinner: @rice.'],
	['with the space before it', 0, 'Dinner: bread @a{}', 'Dinner: bread'],
	['before a backslash', 0, 'Dinner: @a{} \\\n@b{}', 'Dinner: \\\n@b{}'],
	['with its line', 1, 'Dinner: \\\n- @a{}\n- @b{}\n- @c{}', 'Dinner: \\\n- @a{}\n- @c{}'],
	['with its line and the comma of the line before', 1, 'Dinner: @a{},\n@b{}', 'Dinner: @a{}'],
	['with a comma on the line before, and text behind it', 1, 'Dinner: @a{},\n@b{} with bread', 'Dinner: @a{}\nwith bread'],
	['with a comma, and its line', 1, '@a{},\n@b{},\n@c{}', '@a{},\n@c{}'],
	['and keeps a comment behind it', 0, 'Dinner: @a{} -- @yum', 'Dinner: -- @yum'],
	['and keeps a comment behind it and text', 0, 'Dinner: bread @a{} -- @yum', 'Dinner: bread -- @yum'],
	['and keeps a comment inside it', 0, 'Dinner: @./So[- x -]up{}, @b{}', 'Dinner: [- x -]@b{}'],
	['and keeps a comment on the line between two dishes', 1, 'Dinner: @a{}\n@b{} -- good\n@c{}', 'Dinner: @a{}\n\\ -- good\n@c{}'],
	['and keeps a comment on an indented line behind a comma', 1, 'Dinner: @a{},\n  @b{} -- good\n@c{}', 'Dinner: @a{}\n  \\ -- good\n@c{}'],
	['below a backslash', 1, 'Dinner: @a{} \\\nbread @b{} and @c{}', 'Dinner: @a{} \\\nbread and @c{}'],
	['and keeps the text before a colon', 0, 'bread @a{}:', 'bread :'],
	['and keeps a comment on the first line', 0, '@b{} -- good\n@c{}', '-- good\n@c{}'],
	['and keeps a comment on the last line', 1, '@b{}\n@c{} -- good', '@b{}\n-- good'],
	['and keeps a note', 0, 'Dinner: @a\n> note', 'Dinner:\n> note'],
	['with its meal', 1, 'Lunch: @a\n\nDinner: - @b{}!', 'Lunch: @a'],
	['with its meal above a different meal', 0, 'Lunch: @a\n\nDinner: @b{}', '\nDinner: @b{}'],
	['with its meal below a comment', 0, '-- Lunch: @x\nLunch: @a', '-- Lunch: @x']
])('removes a dish %s', (_case, index, before, after) => {
	expect(removeDish(onFriday(before), WEEK, { date: FRIDAY, index })).toBe(onFriday(after));
	expect(removeDish(onWindows(before), WEEK, { date: FRIDAY, index })).toBe(onWindows(after));
	expect(removeDish(atEnd(before), WEEK, { date: FRIDAY, index }).trimEnd()).toBe(atEnd(after));
});

it('removes a day only if nothing else is left under its heading', () => {
	const remove = (friday: string, shouldKeepDay = false) =>
		removeDish(inWeek(friday), WEEK, { date: FRIDAY, index: 0 }, shouldKeepDay).slice(above.length, -below.length);
	expect(remove('== Friday ==\n\nDinner: @a\n\n')).toBe('');
	expect(remove('== Friday ==\n\nDinner: @a\n\n', true)).toBe('== Friday ==\n\n');
	expect(remove('== Friday ==\n\n> note\n\nDinner: @a\n\n')).toBe('== Friday ==\n\n> note\n\n');
	expect(remove('== Friday ==\nDinner: @a\n\n-- note\n')).toBe('== Friday ==\n\n-- note\n');
	expect(remove('== Friday == -- party\nDinner: @a\n')).toBe('== Friday == -- party\n');
	expect(remove('== Friday ==\nDinner: @a\n== Friday ==\nLunch: @b\n')).toBe('== Friday ==\nLunch: @b\n');
	expect(removeDish('---\ntitle: x\n---\n\n== Friday ==\n@a\n', WEEK, { date: FRIDAY, index: 0 })).toBe('---\ntitle: x\n---\n\n');
	expect(removeDish('== Monday ==\n@a\n\n\n== Friday ==\n@a\n\n', WEEK, { date: FRIDAY, index: 0 })).toBe('== Monday ==\n@a\n');
});

const menu = (front: string, friday: string) =>
	`---\n${front}---\n== Wednesday ==\nDinner: @./Soup{}\n\n== Friday ==\n${friday}\n\nLunch: @./Soup{}\n\n== Party ==\nDinner: @./Soup{}\n`;

it('writes the dinner servings in place on the dinner recipes of the dates', () => {
	const written = 'dinner: @./Stew. @./So[- x -]up {4} and @./Pie{2[- old -]%kg}, @./Same{ 3 % servings } @./Bread{1} @salt';
	const apply = (text: string) => applyDinnerServings(text, WEEK, [FRIDAY], (path) => path !== 'Bread');
	const three = 'dinner servings: 3\n';
	const changed =
		'dinner: @./Stew{3%servings}. @./So[- x -]up {3%servings} and @./Pie{3%servings[- old -]}, @./Same{ 3 % servings } @./Bread{1} @salt';
	expect(apply(menu(three, written))).toBe(menu(three, changed));
	const removed = 'dinner: @./Stew{}. @./So[- x -]up {} and @./Pie{[- old -]}, @./Same{} @./Bread{1} @salt';
	expect(apply(menu('title: x\n', changed))).toBe(menu('title: x\n', removed));
	const withOverride = setServings(menu(three, 'Dinner: @./Stew'), FRIDAY, 6);
	expect(apply(withOverride)).toBe(menu(`${three}dinner servings by day:\n  2026-12-04: 6\n`, 'Dinner: @./Stew{6%servings}'));
	expect(setServings(menu(three, written), null, 5)).toBe(menu('dinner servings: 5\n', written));
});

it('edits a long menu in linear time', () => {
	expectLinear((n) => {
		const text = `== Friday ==\nDinner: ${'@./Soup, '.repeat(n / 10)}${' '.repeat(n)}[- ${'-- '.repeat(n)} -] @rice`;
		const written = applyDinnerServings(setServings(text, null, 3), WEEK, [FRIDAY], () => true);
		removeDish(written, WEEK, { date: FRIDAY, index: 1 });
		addDish(text, WEEK, { date: FRIDAY, label: 'Lunch' }, rice);
	});
});

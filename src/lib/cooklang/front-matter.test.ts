import { expect, it } from 'vitest';
import { setFrontMatterValue, splitFrontMatter } from './front-matter';

it('splits the front matter from the body, and says why it cannot read it', () => {
	expect(splitFrontMatter('---\na: 1\n---\nbody')).toEqual({ meta: { a: 1 }, body: 'body', problem: null });
	expect(splitFrontMatter('body')).toEqual({ meta: {}, body: 'body', problem: null });
	expect(splitFrontMatter('---\n- a\n---\nbody')).toEqual({ meta: {}, body: 'body', problem: 'it must have keys with values' });
	expect(splitFrontMatter('---\na: [\n---\nbody')).toEqual({
		meta: {},
		body: 'body',
		problem: expect.stringMatching(/ at line \d+, column \d+$/v) as string
	});
	expect(splitFrontMatter('---\n~\n---\nbody')).toEqual({ meta: {}, body: 'body', problem: null });
	expect(splitFrontMatter('---\nhello\n---\nbody')).toEqual({ meta: {}, body: 'body', problem: 'it must have keys with values' });
	expect(splitFrontMatter('---  \na: 1\n---')).toEqual({ meta: { a: 1 }, body: '', problem: null });
	expect(splitFrontMatter('intro\n---\na: 1\n---\n')).toEqual({ meta: {}, body: 'intro\n---\na: 1\n---\n', problem: null });
});

const text = (part: string) => `---\n${part}\n---\nbody\n`;
const WEEK = 'dinner servings';
const DAYS = 'dinner servings by day';

it.each([
	['a new key goes behind the last one', 'title:   "x" # t', 'title:   "x" # t\ndinner servings: 5', null],
	['and before a comment at the end', 'title: x\n# end', 'title: x\ndinner servings: 5\n# end', null],
	['a comment behind the value', 'dinner servings: 3  # us\ntitle:   "x"', 'dinner servings: 5  # us\ntitle:   "x"', '# us\ntitle:   "x"'],
	['the last line', 'title: x\ndinner servings: 3', 'title: x\ndinner servings: 5', 'title: x'],
	['a key without a value', 'dinner servings:\ntitle: x', 'dinner servings: 5\ntitle: x', 'title: x'],
	['a map and a comment at the end', 'a:\n  b: 1\n\n# end', 'a:\n  b: 1\ndinner servings: 5\n\n# end', null],
	['only a comment for a value', 'dinner servings: # none', 'dinner servings: 5 # none', '# none'],
	['spaces before the keys', '  title: x\n  dinner servings: 2', '  title: x\n  dinner servings: 5', '  title: x'],
	['new key with spaces before it', '  title: x', '  title: x\n  dinner servings: 5', null],
	['a blank line and a comment below', 'dinner servings: 3\n\n# c\nz: 1', 'dinner servings: 5\n\n# c\nz: 1', '\n# c\nz: 1'],
	['a value on more lines', 'dinner servings:\n  - 3\n  - 4\nz: 1', 'dinner servings: 5\nz: 1', 'z: 1'],
	['a map between braces', '{dinner servings: 3, z: 1}', '{ dinner servings: 5, z: 1 }', '{ z: 1 }'],
	['only a comment', '# only', '# only\n\ndinner servings: 5', null],
	['an empty value', '~', 'dinner servings: 5', null],
	['a long line that YAML can fold', `? a\nz: ${'word '.repeat(30)}end`, `a: null\nz: ${'word '.repeat(30)}end\ndinner servings: 5`, null]
])('sets and removes a value of the front matter with %s', (_case, yaml, set, removed) => {
	expect(setFrontMatterValue(text(yaml), [WEEK], 5)).toBe(text(set));
	expect(setFrontMatterValue(text(yaml), [WEEK], null)).toBe(text(removed ?? yaml));
});

it.each([
	['a new map', 'title: x', 'title: x\ndinner servings by day:\n  2026-12-04: 5', null],
	['new map with spaces before the keys', ' title: x', ' title: x\n dinner servings by day:\n   2026-12-04: 5', null],
	[
		'comments',
		'dinner servings by day:\n  # c\n  2026-12-04: 6 # party\nz: 1',
		'dinner servings by day:\n  # c\n  2026-12-04: 5 # party\nz: 1',
		'  # c\n  # party\nz: 1'
	],
	[
		'an earlier and a later date',
		'dinner servings by day:\n    2026-12-03: 6 # x\n    2026-12-05: 6',
		'dinner servings by day:\n    2026-12-03: 6 # x\n    2026-12-04: 5\n    2026-12-05: 6',
		null
	],
	[
		'earlier dates and a key below',
		'dinner servings by day:\n  2026-12-02: 6\n  2026-12-03: 6 # x\n\nz: 1',
		'dinner servings by day:\n  2026-12-02: 6\n  2026-12-03: 6 # x\n  2026-12-04: 5\n\nz: 1',
		null
	],
	[
		'one other date',
		'dinner servings by day:\n  2026-12-04: 6\n  friday: 4',
		'dinner servings by day:\n  2026-12-04: 5\n  friday: 4',
		'dinner servings by day:\n  friday: 4'
	],
	['a map between braces', 'a: 1\ndinner servings by day: {2026-12-04: 6}', 'a: 1\ndinner servings by day: { 2026-12-04: 5 }', 'a: 1'],
	['a value that is not a map', 'dinner servings by day: x', 'dinner servings by day:\n  2026-12-04: 5', null],
	['a date without a value', 'dinner servings by day:\n  ? 2026-12-04\nz: 1', 'dinner servings by day:\n  2026-12-04: 5\nz: 1', 'z: 1']
])('sets and removes a date in a map of the front matter with %s', (_case, yaml, set, removed) => {
	expect(setFrontMatterValue(text(yaml), [DAYS, '2026-12-04'], 5)).toBe(text(set));
	expect(setFrontMatterValue(text(yaml), [DAYS, '2026-12-04'], null)).toBe(text(removed ?? yaml));
});

it('adds front matter to a text without it, and removes front matter without a value', () => {
	expect(setFrontMatterValue('\nbody', [WEEK], 5)).toBe('---\ndinner servings: 5\n---\n\n\nbody');
	expect(setFrontMatterValue('body', [WEEK], null)).toBe('body');
	expect(setFrontMatterValue('---\ndinner servings: 5\n---\n\n\nbody', [WEEK], null)).toBe('\nbody');
	expect(setFrontMatterValue('---\ndinner servings by day:\n  2026-12-04: 5\n---\nbody\nend', [DAYS, '2026-12-04'], null)).toBe(
		'body\nend'
	);
});

it('keeps the line ends of Windows', () => {
	expect(setFrontMatterValue('a\r\nb', [DAYS, '2026-12-04'], 5)).toBe(
		'---\r\ndinner servings by day:\r\n  2026-12-04: 5\r\n---\r\n\r\na\r\nb'
	);
	expect(setFrontMatterValue('---\r\ntitle: x\r\n---\r\n', [WEEK], 5)).toBe('---\r\ntitle: x\r\ndinner servings: 5\r\n---\r\n');
	expect(setFrontMatterValue('---\r\ndinner servings: 5\r\na: 1\r\n---\r\n', [WEEK], null)).toBe('---\r\na: 1\r\n---\r\n');
	expect(setFrontMatterValue('---\r\ndinner servings: 5\r\n---\r\n\r\nbody', [WEEK], null)).toBe('body');
});

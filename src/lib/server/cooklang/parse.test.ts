import { beforeEach, describe, expect, it } from 'vitest';
import { expectLinear } from '../../../test/linear';
import { cleanReport, hideTimersWithoutAmount, parseRecipe, parserErrors, parseServings, referencePath } from './parse';
import type { ParsedRecipe } from '../../cooklang/types';

const recipe = `---
title: Pancakes
description: Fluffy
tags: [breakfast, sweet]
servings: 4 portions
source: https://example.com/pancakes
author: Jane
prep time: 10 min
cook time: 20 min
cuisine: American
course: breakfast
difficulty: easy
diet: vegetarian, nut-free
image: https://example.com/p.jpg
locale: en_GB
rating: 5
---
= Batter

Whisk @flour{1 1/2%cups}(sifted), @egg{2} and @?vanilla{1%tsp} in a #bowl{}. Rest for ~rest{10%minutes}.

> Don't overmix.

== Cooking ==

Fry with @butter{=1%tbsp} on a #?griddle{} for ~{2-3%min}. Serve with @./sauces/Berry Sauce{2}.
Add @-secret{1} and @&flour{1/2%cup}.
`;

describe('parseRecipe', () => {
	let parsed: ParsedRecipe;
	// Parsed per test so Stryker's active mutant applies.
	beforeEach(() => {
		parsed = parseRecipe(recipe);
	});

	it('reads canonical metadata', () => {
		expect(parsed.meta).toMatchObject({
			title: 'Pancakes',
			description: 'Fluffy',
			tags: ['breakfast', 'sweet'],
			servings: 4,
			servingsLabel: 'portions',
			sourceUrl: 'https://example.com/pancakes',
			author: 'Jane',
			cuisine: 'American',
			course: 'breakfast',
			difficulty: 'easy',
			diet: ['vegetarian', 'nut-free'],
			image: 'https://example.com/p.jpg',
			locale: 'en_GB',
			time: { prep: 10, cook: 20, total: 30 }
		});
		expect(parsed.meta.custom).toEqual({ rating: 5 });
	});

	it('reads ingredients with modifiers, notes and references', () => {
		const byName = (name: string) => parsed.ingredients.find((index) => index.name === name && !index.isReference);
		expect(byName('flour')).toMatchObject({
			note: 'sifted',
			quantity: { value: { kind: 'number', value: 1.5 }, unit: 'cups', scalable: true }
		});
		expect(byName('vanilla')?.optional).toBe(true);
		expect(byName('butter')?.quantity?.scalable).toBe(false);
		expect(byName('secret')?.hidden).toBe(true);
		expect(byName('Berry Sauce')?.reference).toBe('sauces/Berry Sauce');
		expect(parsed.ingredients.find((index) => index.isReference)?.name).toBe('flour');
	});

	it('reads cookware and timers', () => {
		expect(parsed.cookware.map((c) => [c.name, c.optional])).toEqual([
			['bowl', false],
			['griddle', true]
		]);
		expect(parsed.timers[0]).toMatchObject({ name: 'rest', seconds: 600 });
		expect(parsed.timers[1]).toMatchObject({
			name: null,
			seconds: 120,
			quantity: { value: { kind: 'range', start: 2, end: 3 } }
		});
	});

	it('keeps sections, steps, notes and inline quantities such as oven temperatures in order', () => {
		expect(parsed.sections.map((s) => s.name)).toEqual(['Batter', 'Cooking']);
		const first = parsed.sections.at(0);
		expect(first?.content.map((c) => c.type)).toEqual(['step', 'note']);
		expect(first?.content.at(1)).toEqual({ type: 'note', text: "Don't overmix." });
		const content = first?.content.at(0);
		const step = content?.type === 'step' ? content.step : null;
		expect(step?.number).toBe(1);
		expect(step?.items.at(0)).toEqual({ type: 'text', value: 'Whisk ' });
		expect(step?.items.at(1)).toEqual({ type: 'ingredient', index: 0 });
		expect(step?.items.some((item) => item.type === 'cookware')).toBe(true);
		expect(step?.items.some((item) => item.type === 'timer')).toBe(true);
		expect(parsed.warnings).toEqual(expect.arrayContaining([expect.stringContaining('servings')]));
		{
			const hot = parseRecipe('Heat the #oven{} to 220 °C, or 2 cups.');
			const content = hot.sections.at(0)?.content.at(0);
			const step = content?.type === 'step' ? content.step : null;
			expect(step?.items).toEqual([
				{ type: 'text', value: 'Heat the ' },
				{ type: 'cookware', index: 0 },
				{ type: 'text', value: ' to ' },
				{ type: 'quantity', quantity: { value: { kind: 'number', value: 220 }, unit: '°C', scalable: false } },
				{ type: 'text', value: ', or ' },
				{ type: 'quantity', quantity: { value: { kind: 'number', value: 2 }, unit: 'cups', scalable: false } },
				{ type: 'text', value: '.' }
			]);
		}
	});

	it('handles a recipe without metadata', () => {
		const plain = parseRecipe('Boil @water{1%l}.');
		expect(plain.meta.title).toBeNull();
		expect(plain.meta.tags).toEqual([]);
		expect(plain.meta.time).toEqual({ total: null, prep: null, cook: null });
		expect(plain.meta.servings).toBeNull();
		expect(plain.warnings).toEqual([]);
		expect(plain.meta).toMatchObject({
			description: null,
			servingsLabel: null,
			author: null,
			sourceName: null,
			sourceUrl: null,
			course: null,
			cuisine: null,
			difficulty: null,
			diet: [],
			image: null,
			locale: null,
			custom: {}
		});
	});

	it('reads text amounts and gives no seconds to a timer with a text amount or no unit', () => {
		expect(parseRecipe('Add @salt{a pinch}.').ingredients.at(0)?.quantity).toEqual({
			value: { kind: 'text', value: 'a pinch' },
			unit: null,
			scalable: false
		});
		const cases = [
			['Wait ~{1 x%min}.', { value: { kind: 'text', value: '1 x' }, unit: 'min' }],
			['Wait ~{5}.', { value: { kind: 'number', value: 5 }, unit: null }]
		] as const;
		for (const [text, quantity] of cases) expect(parseRecipe(text).timers.at(0), text).toMatchObject({ quantity, seconds: null });
	});

	it('reads a single total time and numeric servings', () => {
		const timed = parseRecipe('---\ntime: 1h30m\nservings: 2\nimages: [a.jpg, b.jpg]\n---\nStir.');
		expect(timed.meta.time).toEqual({ total: 90, prep: null, cook: null });
		expect(timed.meta.servings).toBe(2);
		expect(timed.meta.image).toBe('a.jpg');
	});
});

describe('parseRecipe metadata variants', () => {
	it('reads serves, lists, a single image, the locale and a prep time on its own', () => {
		const meta = parseRecipe(
			'---\nserves: 3\ncuisine: [Italian, French]\ndescription: {a: 1}\ndiet: [vegan, "", 5]\nimage: https://x/a.jpg\nlocale: en\nprep time: 10 min\n---\nx'
		).meta;
		expect(meta).toMatchObject({
			servings: 3,
			cuisine: 'Italian, French',
			description: null,
			diet: ['vegan', '5'],
			image: 'https://x/a.jpg',
			locale: 'en',
			time: { total: 10, prep: 10, cook: null }
		});
		expect(parseRecipe('---\ndiet: vegan, , keto\ncourse: [" ", ""]\n---\nx').meta).toMatchObject({
			diet: ['vegan', 'keto'],
			course: null
		});
	});

	it('keeps servings text that the parser does not read, a cook time on its own and an empty time', () => {
		expect(parseRecipe('---\nservings: a few\n---\nx').meta).toMatchObject({ servings: null, servingsLabel: 'a few' });
		expect(parseRecipe('---\ncook time: 20 min\n---\nx').meta.time).toEqual({ total: 20, prep: null, cook: 20 });
		expect(parseRecipe('---\ntime: {}\n---\nx').meta.time).toEqual({ total: null, prep: null, cook: null });
	});

	it('keeps commas inside list items', () => {
		expect(parseRecipe('---\ndiet: ["low fat, high fibre", vegan]\n---\nx').meta.diet).toEqual(['low fat, high fibre', 'vegan']);
	});

	it('reads several modifiers on one ingredient', () => {
		const [salt, pepper, flour] = parseRecipe('Mix @?-salt{1}, @-?pepper and @flour.').ingredients;
		expect(salt).toMatchObject({ optional: true, hidden: true });
		expect(pepper).toMatchObject({ optional: true, hidden: true });
		expect(flour).toMatchObject({ optional: false, hidden: false });
	});
});

describe('parseServings', () => {
	it('reads a number and a label', () => {
		const cases: [unknown, number | null, string | null][] = [
			[4, 4, null],
			[0, null, null],
			['6 portions', 6, 'portions'],
			['2,5', 2.5, null],
			['a few', null, 'a few'],
			[null, null, null],
			['', null, null],
			[-2, null, null],
			['12 people', 12, 'people'],
			['2.25', 2.25, null],
			['6portions', 6, 'portions'],
			['0 people', null, 'people'],
			['about 4', null, 'about 4'],
			[{ a: 1 }, null, null],
			['4 big\nportions', null, '4 big\nportions'],
			['4\nportions', 4, 'portions'],
			['4 \u{2028} big', 4, 'big'],
			['4 big\rportions', null, '4 big\rportions'],
			['4 big\u{2028}portions', null, '4 big\u{2028}portions'],
			['4 big\u{2029}portions', null, '4 big\u{2029}portions'],
			[true, null, 'true']
		];
		for (const [input, servings, label] of cases) expect(parseServings(input), String(input)).toEqual({ servings, label });
	});
});

describe('referencePath', () => {
	it('drops the leading dot', () => {
		expect(referencePath(['.', 'sauces'], 'Hollandaise')).toBe('sauces/Hollandaise');
		expect(referencePath([], 'Bread')).toBe('Bread');
		expect(referencePath(['', '.', 'a'], 'b')).toBe('a/b');
	});
});

// A recipe with a parser warning and an error after the key. The parser does not check the key `notes`.
function withKey(key: string, value: string) {
	return `---\n${key}: ${value}\nservings: some\n---\nAdd @&missing{1}.`;
}

describe('parser reports', () => {
	it('strips markup, decodes entities and keeps only the warnings that name an error', () => {
		expect(cleanReport("<span style='x'>Warning:</span> key &#39;a&#39; &amp; &lt;b&gt;")).toEqual(["Warning: key 'a' & <b>"]);
		expect(cleanReport('  ')).toEqual([]);
		expect(cleanReport('a <b <c> d < e')).toEqual(['a  d < e']);
		const parsed = parseRecipe('x');
		expect(parserErrors(parsed)).toEqual([]);
		const warnings = ['Error: bad timer', 'Warning: Errors ahead', 'Some Error here', 'error: lower case'];
		expect(parserErrors({ ...parsed, warnings })).toEqual(['Error: bad timer', 'Some Error here']);
	});

	it('reads the amounts of the yield, and hides the parser warning on a yield that Sous reads', () => {
		const grams = { value: { kind: 'number', value: 500 }, unit: 'g', scalable: true };
		const jars = { value: { kind: 'number', value: 2 }, unit: 'jars', scalable: true };
		const loaves = { value: { kind: 'range', start: 1, end: 2 }, unit: 'loaves', scalable: true };
		const cases: [value: string, amounts: unknown[], isReadable: boolean][] = [
			['500 g', [grams], true],
			['500%g', [grams], true],
			['1-2 loaves', [loaves], true],
			['[500 g, 2 jars]', [grams, jars], true],
			['[[2 jars]]', [jars], true],
			['many', [], false],
			['', [], false],
			['[]', [], false],
			['[500 g, many]', [grams], false],
			['[500 g, ""]', [grams], false],
			['{a: 1}', [], false]
		];
		for (const [value, amounts, isReadable] of cases) {
			const parsed = parseRecipe(withKey('yield', value));
			const others = parseRecipe(withKey('notes', value)).warnings;
			expect(parsed.meta.yield, value).toEqual(amounts);
			if (isReadable) expect(parsed.warnings, value).toEqual(others);
			else {
				expect(parsed.warnings.join('\n'), value).toMatch(/^Warning: Unsupported value for key: 'yield'\n/v);
				expect(parsed.warnings.join('\n').endsWith(`\n${others.join('\n')}`), value).toBe(true);
			}
		}
		expect(parseRecipe('---\nyield: 500 g\n---\nAdd @salt.').warnings).toEqual([]);
		expect(parseRecipe('Add @salt.').meta.yield).toEqual([]);
	});
});

describe('parser crashes', () => {
	it('shows timers without an amount as text', () => {
		for (const text of ['Wait ~rest{} then serve.', 'Wait ~{} then serve.', 'Wait ~rest then serve.', 'Wait ~{%min} then serve.']) {
			const parsed = parseRecipe(text);
			expect(parsed.warnings.at(0)).toMatch(/timers have no amount/v);
			expect(parsed.sections.at(0)?.content).toHaveLength(1);
		}
		expect(parseRecipe('Wait ~rest{} then serve.').sections.at(0)?.content.at(0)).toMatchObject({
			step: { items: [{ type: 'text', value: 'Wait ≈rest{} then serve.' }] }
		});
		const mixed = parseRecipe('Wait ~rest{} and ~{5%minutes}.');
		expect(mixed.timers).toHaveLength(1);
		expect(mixed.timers.at(0)?.seconds).toBe(300);
		expect(parseRecipe('Add @salt.').warnings).toEqual([]);
	});
});

// The regex that hideTimersWithoutAmount replaces, as [source, flags].
const OLD_TIMER_WITHOUT_AMOUNT = [String.raw`~(?![^\n#@{}~]*\{[^\n}]*\d)`, 'g'] as const;

describe('linear scans', () => {
	it('hides the same timers as the old pattern', () => {
		const pieces = ['~', '{', '}', '\n', '#', '@', '1', 'x', ' ', '%', '~rest', '{5%min}', '{%min}', '9'];
		let state = 7;
		for (let round = 0; round < 3000; round++) {
			const text = Array.from({ length: round % 16 }, () => {
				state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
				return pieces[state % pieces.length];
			}).join('');
			expect(hideTimersWithoutAmount(text), text).toBe(text.replaceAll(new RegExp(...OLD_TIMER_WITHOUT_AMOUNT), '≈'));
		}
	});

	it('reads 50,000 characters of timers, servings and report tags in linear time', () => {
		expectLinear((size) => hideTimersWithoutAmount('~{'.repeat(size / 2)), undefined, 'timers');
		expectLinear((size) => parseServings(`${'1'.repeat(size)}\n`), undefined, 'servings');
		expectLinear((size) => cleanReport('<'.repeat(size)), undefined, 'report tags');
	});
});

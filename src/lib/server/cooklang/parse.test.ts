import { beforeEach, describe, expect, it } from 'vitest';
import { cleanReport, parseRecipe, parserErrors, parseServings, referencePath } from './parse';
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

	it('keeps sections, steps and notes in order', () => {
		expect(parsed.sections.map((s) => s.name)).toEqual(['Batter', 'Cooking']);
		const [first] = parsed.sections;
		expect(first.content.map((c) => c.type)).toEqual(['step', 'note']);
		expect(first.content[1]).toEqual({ type: 'note', text: "Don't overmix." });
		const step = first.content[0].type === 'step' ? first.content[0].step : null;
		expect(step?.number).toBe(1);
		expect(step?.items[0]).toEqual({ type: 'text', value: 'Whisk ' });
		expect(step?.items[1]).toEqual({ type: 'ingredient', index: 0 });
		expect(step?.items.some((index) => index.type === 'cookware')).toBe(true);
		expect(step?.items.some((index) => index.type === 'timer')).toBe(true);
		expect(parsed.warnings).toEqual(expect.arrayContaining([expect.stringContaining('servings')]));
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

	it('reads text amounts', () => {
		expect(parseRecipe('Add @salt{a pinch}.').ingredients[0].quantity).toEqual({
			value: { kind: 'text', value: 'a pinch' },
			unit: null,
			scalable: false
		});
	});

	it('gives no seconds to a timer with a text amount', () => {
		const [timer] = parseRecipe('Wait ~{1 x%min}.').timers;
		expect(timer).toMatchObject({ quantity: { value: { kind: 'text', value: '1 x' }, unit: 'min' }, seconds: null });
	});

	it('keeps inline quantities such as oven temperatures', () => {
		const hot = parseRecipe('Heat the #oven{} to 220 °C, or 2 cups.');
		const step = hot.sections[0].content[0].type === 'step' ? hot.sections[0].content[0].step : null;
		expect(step?.items).toEqual([
			{ type: 'text', value: 'Heat the ' },
			{ type: 'cookware', index: 0 },
			{ type: 'text', value: ' to ' },
			{ type: 'quantity', quantity: { value: { kind: 'number', value: 220 }, unit: '°C', scalable: false } },
			{ type: 'text', value: ', or ' },
			{ type: 'quantity', quantity: { value: { kind: 'number', value: 2 }, unit: 'cups', scalable: false } },
			{ type: 'text', value: '.' }
		]);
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

	it('keeps servings text that the parser does not read, and a cook time on its own', () => {
		expect(parseRecipe('---\nservings: a few\n---\nx').meta).toMatchObject({ servings: null, servingsLabel: 'a few' });
		expect(parseRecipe('---\ncook time: 20 min\n---\nx').meta.time).toEqual({ total: 20, prep: null, cook: 20 });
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
	it.each([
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
		['4 big\nportions', null, '4 big\nportions']
	])('%s', (input, servings, label) => {
		expect(parseServings(input)).toEqual({ servings, label });
	});
});

describe('referencePath', () => {
	it('drops the leading dot', () => {
		expect(referencePath(['.', 'sauces'], 'Hollandaise')).toBe('sauces/Hollandaise');
		expect(referencePath([], 'Bread')).toBe('Bread');
		expect(referencePath(['', '.', 'a'], 'b')).toBe('a/b');
	});
});

describe('cleanReport', () => {
	it('strips markup and decodes entities', () => {
		expect(cleanReport("<span style='x'>Warning:</span> key &#39;a&#39; &amp; &lt;b&gt;")).toEqual(["Warning: key 'a' & <b>"]);
		expect(cleanReport('  ')).toEqual([]);
	});
});

describe('parserErrors', () => {
	it('keeps only the warnings that name an error', () => {
		const parsed = parseRecipe('x');
		expect(parserErrors(parsed)).toEqual([]);
		const warnings = ['Error: bad timer', 'Warning: Errors ahead', 'Some Error here', 'error: lower case'];
		expect(parserErrors({ ...parsed, warnings })).toEqual(['Error: bad timer', 'Some Error here']);
	});
});

describe('parser crashes', () => {
	it('shows timers without an amount as text', () => {
		for (const text of ['Wait ~rest{} then serve.', 'Wait ~{} then serve.', 'Wait ~rest then serve.', 'Wait ~{%min} then serve.']) {
			const parsed = parseRecipe(text);
			expect(parsed.warnings[0]).toMatch(/timers have no amount/);
			expect(parsed.sections[0].content).toHaveLength(1);
		}
		expect(parseRecipe('Wait ~rest{} then serve.').sections[0].content[0]).toMatchObject({
			step: { items: [{ type: 'text', value: 'Wait ≈rest{} then serve.' }] }
		});
		const mixed = parseRecipe('Wait ~rest{} and ~{5%minutes}.');
		expect(mixed.timers).toHaveLength(1);
		expect(mixed.timers[0].seconds).toBe(300);
		expect(parseRecipe('Add @salt.').warnings).toEqual([]);
	});
});

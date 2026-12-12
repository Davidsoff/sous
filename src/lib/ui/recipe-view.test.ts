import { describe, expect, it } from 'vitest';
import { parseRecipe } from '../server/cooklang/parse';
import { allSteps, displayAmount, ingredientKey, ingredientRows, servingsFactor, stepPieces, stepText } from './recipe-view';

const recipe = parseRecipe(`---
servings: 2
---
> Read this first.

Whisk @eggs{2} with @milk{250%ml} in a #bowl{}.

== Bake ==

Add @eggs{1}, @-water{1%l}, @?salt{}(a pinch) and @salt{}(flaky) and @./Sauces/Pesto{2%tbsp}.
Bake for ~oven{20%minutes} then ~{5}.

> Let it cool.
> Really.

Serve with @&eggs{}.
`);

describe('servingsFactor', () => {
	it('scales only with two positive servings', () => {
		expect(servingsFactor(2, 4)).toBe(2);
		expect(servingsFactor(null, 4)).toBe(1);
		expect(servingsFactor(2, null)).toBe(1);
		expect(servingsFactor(0, 4)).toBe(1);
		expect(servingsFactor(-2, 4)).toBe(1);
		expect(servingsFactor(2, 0)).toBe(1);
		expect(servingsFactor(2, -1)).toBe(1);
	});
});

describe('displayAmount', () => {
	it('scales and converts', () => {
		const milk = recipe.ingredients.find((index) => index.name === 'milk')!.quantity;
		expect(displayAmount(milk, 2, 'original')).toBe('500 ml');
		expect(displayAmount(milk, 1, 'imperial')).toMatch(/cup/v);
		expect(displayAmount(null, 2, 'original')).toBeNull();
		expect(displayAmount(null, 1, 'metric')).toBeNull();
		expect(displayAmount({ value: { kind: 'number', value: 3 }, unit: null, scalable: true }, 1, 'original')).toBe('3');
	});
});

describe('ingredientRows', () => {
	it('adds up repeats and skips hidden and back-references', () => {
		const rows = ingredientRows(recipe, 2, 'original');
		expect(rows.map((r) => [r.name, r.amount, r.notes, r.optional, r.reference])).toEqual([
			['eggs', '6', [], false, null],
			['milk', '500 ml', [], false, null],
			['salt', null, ['a pinch'], true, null],
			['salt', null, ['flaky'], false, null],
			['Pesto', '4 tbsp', [], false, 'Sauces/Pesto']
		]);
		const keys = new Set(rows.map((r) => r.key));
		expect(keys.size).toBe(rows.length);
	});

	it('keeps notes once', () => {
		const twice = parseRecipe('Add @salt{}(fine) and @salt{1%tsp}(fine).');
		expect(ingredientRows(twice, 1, 'original')).toMatchObject([{ name: 'salt', amount: '1 tsp', notes: ['fine'] }]);
	});

	it('keeps the unit of a single amount when a repeat has none', () => {
		const butter = parseRecipe('Melt @butter{} and add @butter{4%tbsp}.');
		expect(ingredientRows(butter, 1, 'original')).toMatchObject([{ name: 'butter', amount: '4 tbsp' }]);
		const water = parseRecipe('Boil @water{} and add @water{1500%ml}.');
		expect(ingredientRows(water, 1, 'original')).toMatchObject([{ name: 'water', amount: '1500 ml' }]);
	});

	it('adds spoons only in spoons for each unit system', () => {
		const oil = parseRecipe('Fry in @oil{2%tbsp} and add @oil{2%tbsp}.');
		for (const system of ['original', 'metric', 'imperial'] as const) {
			expect(ingredientRows(oil, 1, system)).toMatchObject([{ name: 'oil', amount: '4 tbsp' }]);
		}
	});

	it('adds amounts in the same unit, in each order', () => {
		const first = parseRecipe('Add @milk{2%tbsp} and @milk{100%ml}.');
		const second = parseRecipe('Add @milk{100%ml} and @milk{2%tbsp}.');
		expect(ingredientRows(first, 1, 'original')).toMatchObject([{ name: 'milk', amount: '130 ml' }]);
		expect(ingredientRows(second, 1, 'original')).toMatchObject([{ name: 'milk', amount: '130 ml' }]);
		expect(ingredientRows(first, 1, 'imperial')).toMatchObject([{ name: 'milk', amount: '0.55 cup' }]);
	});

	it('adds metric and imperial amounts in the original units as metric', () => {
		const milk = parseRecipe('Add @milk{1%cup} and @milk{100%ml}.');
		expect(ingredientRows(milk, 1, 'original')).toMatchObject([{ name: 'milk', amount: '337 ml' }]);
		expect(ingredientRows(milk, 1, 'imperial')).toMatchObject([{ name: 'milk', amount: '1.42 cups' }]);
	});

	it('joins amounts that do not add up', () => {
		const salt = parseRecipe('Add @salt{1%tsp} and @salt{a pinch}.');
		expect(ingredientRows(salt, 1, 'original')).toMatchObject([{ name: 'salt', amount: '1 tsp + a pinch' }]);
	});
});

describe('steps', () => {
	it('lists steps with their section and notes', () => {
		const steps = allSteps(recipe);
		expect(steps.map((s) => [s.section, s.notes])).toEqual([
			[null, ['Read this first.']],
			['Bake', []],
			['Bake', ['Let it cool. Really.']]
		]);
	});

	it('turns steps into pieces and text', () => {
		const steps = allSteps(recipe);
		const first = steps.at(0)!;
		const second = steps.at(1)!;
		const pieces = stepPieces(recipe, first.step, 2, 'original');
		expect(pieces).toEqual([
			{ kind: 'text', text: 'Whisk ' },
			{ kind: 'ingredient', index: 0, name: 'eggs', amount: '4', note: null },
			{ kind: 'text', text: ' with ' },
			{ kind: 'ingredient', index: 1, name: 'milk', amount: '500 ml', note: null },
			{ kind: 'text', text: ' in a ' },
			{ kind: 'cookware', name: 'bowl' },
			{ kind: 'text', text: '.' }
		]);
		expect(stepText(pieces)).toBe('Whisk eggs with milk in a bowl.');
		const bake = stepPieces(recipe, second.step, 1, 'original');
		expect(bake.filter((p) => p.kind === 'timer')).toEqual([
			{ kind: 'timer', index: 0, label: '20 min', name: 'oven', seconds: 1200 },
			{ kind: 'timer', index: 1, label: '5', name: null, seconds: null }
		]);
		expect(bake.find((p) => p.kind === 'ingredient' && p.name === 'salt')).toMatchObject({ note: 'a pinch' });
		expect(stepText(bake)).toContain('20 min');
	});

	it('names timers without a quantity', () => {
		const step = {
			number: 1,
			items: [
				{ type: 'timer' as const, index: 0 },
				{ type: 'timer' as const, index: 1 }
			]
		};
		const timers = {
			...recipe,
			timers: [
				{ name: 'rest', quantity: null, seconds: null },
				{ name: null, quantity: null, seconds: null }
			]
		};
		expect(stepPieces(timers, step, 1, 'original').map((p) => p.kind === 'timer' && p.label)).toEqual(['rest', 'timer']);
	});

	it('names the missing ingredient, cookware or timer of a step', () => {
		const empty = { ...recipe, ingredients: [], cookware: [], timers: [] };
		const steps = allSteps(recipe).map(({ step }) => step);
		const only = (type: string) => {
			const found = steps.flatMap((step) => step.items.filter((item) => item.type === type).map((item) => ({ ...step, items: [item] })));
			const first = found.at(0);
			if (!first) throw new Error(`The recipe has no ${type}.`);
			return first;
		};
		expect(() => stepPieces(empty, only('ingredient'), 1, 'original')).toThrow(
			'The step uses ingredient 0, which the recipe does not have.'
		);
		expect(() => stepPieces(empty, only('cookware'), 1, 'original')).toThrow('The step uses cookware 0, which the recipe does not have.');
		expect(() => stepPieces(empty, only('timer'), 1, 'original')).toThrow('The step uses timer 0, which the recipe does not have.');
	});

	it('shows inline temperatures converted but never scaled', () => {
		const hot = parseRecipe('---\nservings: 2\n---\nHeat the #oven{} to 220 °C. Bake 20 minutes.');
		const step = allSteps(hot).at(0)!;
		const original = stepPieces(hot, step.step, 3, 'original');
		expect(original).toContainEqual({ kind: 'quantity', text: '220 °C' });
		expect(stepText(original)).toBe('Heat the oven to 220 °C. Bake 20 min.');
		expect(stepText(stepPieces(hot, step.step, 3, 'metric'))).toBe('Heat the oven to 220 °C. Bake 20 min.');
		expect(stepText(stepPieces(hot, step.step, 3, 'imperial'))).toBe('Heat the oven to 428 °F. Bake 20 min.');
	});
});

describe('ingredientKey', () => {
	it('keys references and optional ingredients apart', () => {
		expect(ingredientKey({ name: 'Syrup', reference: 'Sauces/Syrup', optional: true })).toBe('syrup|Sauces/Syrup|true');
		expect(ingredientKey({ name: 'Salt', reference: null, optional: false })).toBe('salt||false');
	});
});

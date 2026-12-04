import { describe, expect, it } from 'vitest';
import { indexAisle, parseAisle } from './aisle';
import { parseMenu, type Menu } from './menu';
import { parsePantry } from './pantry';
import { parseQuantity } from './quantity';
import { parseShoppingList } from './shopping';
import { buildShoppingList, collectNeeds, OTHER, referenceFactor, type Need, type ShoppingLoader } from './shopping-list';
import type { ParsedRecipe, RecipeIngredient } from './types';

function ingredient(name: string, quantity: string | null, extra: Partial<RecipeIngredient> = {}): RecipeIngredient {
	return { name, quantity: parseQuantity(quantity), note: null, optional: false, hidden: false, reference: null, isReference: false, ...extra };
}

function recipe(title: string | null, servings: number | null, ingredients: RecipeIngredient[], custom: Record<string, unknown> = {}): ParsedRecipe {
	return {
		meta: {
			title,
			description: null,
			tags: [],
			servings,
			servingsLabel: null,
			author: null,
			sourceName: null,
			sourceUrl: null,
			course: null,
			cuisine: null,
			difficulty: null,
			diet: [],
			time: { total: null, prep: null, cook: null },
			image: null,
			locale: null,
			custom
		},
		ingredients,
		cookware: [],
		timers: [],
		sections: [],
		warnings: []
	};
}

const recipes: Record<string, ParsedRecipe> = {
	Pasta: recipe('Pasta', 2, [
		ingredient('spaghetti', '200%g'),
		ingredient('salt', '=1%tsp'),
		ingredient('parmesan', '50%g', { optional: true }),
		ingredient('water', '2%l', { hidden: true }),
		ingredient('Tomato Sauce', '250%ml', { reference: 'sauces/Tomato Sauce' })
	]),
	'sauces/Tomato Sauce': recipe(null, null, [ingredient('tomatoes', '400%g'), ingredient('garlic', '2%cloves')], { yield: '500%ml' }),
	Loop: recipe('Loop', 1, [ingredient('Loop', '1', { reference: 'Loop' })]),
	Salad: recipe('Salad', 4, [ingredient('lettuce', '1'), ingredient('Garlic', '1%clove')])
};

const menus: Record<string, Menu> = {
	'Plans/Week': parseMenu('---\nservings: 4\n---\n== Monday ==\nDinner: @./Pasta{}, @bread{1}\n\n== Tuesday ==\n@./Salad{2}')
};

const loader: ShoppingLoader = {
	recipe: async (path) => recipes[path] ?? null,
	menu: async (path) => menus[path] ?? null
};

describe('referenceFactor', () => {
	const pasta = recipes.Pasta;
	it('defaults to the recipe as written', () => {
		expect(referenceFactor(pasta, null)).toEqual({ factor: 1, warning: null });
	});
	it('scales to default servings', () => {
		expect(referenceFactor(pasta, null, 4).factor).toBe(2);
		expect(referenceFactor(recipes['sauces/Tomato Sauce'], null, 3).factor).toBe(3);
	});
	it('multiplies by a plain number', () => {
		expect(referenceFactor(pasta, parseQuantity('3')).factor).toBe(3);
		expect(referenceFactor(pasta, parseQuantity('2-3')).factor).toBe(2);
	});
	it('targets servings', () => {
		expect(referenceFactor(pasta, parseQuantity('6%servings')).factor).toBe(3);
		expect(referenceFactor(pasta, parseQuantity('1%serving')).factor).toBe(0.5);
		expect(referenceFactor(recipes.Loop, parseQuantity('3%Servings')).factor).toBe(3);
	});
	it('scales by yield in compatible units', () => {
		const sauce = recipes['sauces/Tomato Sauce'];
		expect(referenceFactor(sauce, parseQuantity('250%ml')).factor).toBe(0.5);
		expect(referenceFactor(sauce, parseQuantity('1%l')).factor).toBe(2);
		const jars = recipe('Jam', null, [], { yield: ['2%jars', '500%g'] });
		expect(referenceFactor(jars, parseQuantity('4%Jars')).factor).toBe(2);
	});
	it('warns when no yield matches', () => {
		const result = referenceFactor(recipes['sauces/Tomato Sauce'], parseQuantity('200%g'));
		expect(result).toEqual({ factor: 1, warning: 'No yield in g to scale a recipe by' });
		expect(referenceFactor(pasta, parseQuantity('2%cups')).warning).toBe('No yield in cups to scale Pasta by');
		expect(referenceFactor(recipe('Zero', null, [], { yield: '0%ml' }), parseQuantity('2%ml')).factor).toBe(1);
	});
	it('ignores text quantities', () => {
		expect(referenceFactor(pasta, parseQuantity('a lot'))).toEqual({ factor: 1, warning: null });
	});
});

describe('collectNeeds', () => {
	it('expands recipes, sub-recipes and free items', async () => {
		const result = await collectNeeds(parseShoppingList('./Pasta{2}\nolive oil{1%l}\n'), loader);
		expect(result.needs).toEqual([
			{ name: 'spaghetti', quantity: parseQuantity('400%g'), optional: false, source: 'Pasta' },
			{ name: 'salt', quantity: parseQuantity('=1%tsp'), optional: false, source: 'Pasta' },
			{ name: 'tomatoes', quantity: parseQuantity('400%g'), optional: false, source: 'Tomato Sauce' },
			{ name: 'garlic', quantity: parseQuantity('2%cloves'), optional: false, source: 'Tomato Sauce' },
			{ name: 'olive oil', quantity: parseQuantity('1%l'), optional: false, source: 'Added by hand' }
		]);
		expect(result.missing).toEqual([]);
		expect(result.warnings).toEqual([]);
	});

	it('adds accepted optional ingredients and optional references', async () => {
		const text = './Pasta\n  ? parmesan{50%g}\n  ? ./Salad{1}\n  ./Salad{1}\n';
		const result = await collectNeeds(parseShoppingList(text), loader);
		const optional = result.needs.filter((n) => n.optional);
		expect(optional).toEqual([
			{ name: 'parmesan', quantity: parseQuantity('50%g'), optional: true, source: 'Pasta' },
			{ name: 'lettuce', quantity: parseQuantity('1'), optional: true, source: 'Salad' },
			{ name: 'Garlic', quantity: parseQuantity('1%clove'), optional: true, source: 'Salad' }
		]);
		expect(result.needs.filter((n) => n.source === 'Salad' && !n.optional)).toEqual([]);
	});

	it('expands menus with their default servings', async () => {
		const result = await collectNeeds(parseShoppingList('./Plans/Week\n'), loader);
		expect(result.needs.find((n) => n.name === 'spaghetti')?.quantity).toEqual(parseQuantity('400%g'));
		expect(result.needs.find((n) => n.name === 'bread')).toEqual({ name: 'bread', quantity: parseQuantity('1'), optional: false, source: 'Plans/Week' });
		expect(result.needs.find((n) => n.name === 'lettuce')?.quantity).toEqual(parseQuantity('2'));
	});

	it('reports missing recipes and loops', async () => {
		const result = await collectNeeds(parseShoppingList('./Nope\n./Loop\n'), loader);
		expect(result.missing).toEqual(['Nope']);
		expect(result.warnings).toEqual(['Skipped Loop: it refers back to itself']);
	});

	it('passes on yield warnings', async () => {
		const result = await collectNeeds(parseShoppingList('./Pasta{2%cups}\n'), loader);
		expect(result.warnings).toEqual(['No yield in cups to scale Pasta by']);
	});
});

describe('buildShoppingList', () => {
	const aisle = indexAisle(parseAisle('[produce]\ntomatoes|tomato\ngarlic\n[dairy]\nmilk\n'));
	const pantry = parsePantry('[pantry]\nsalt = "1%kg"\nolive_oil = { expire = "01.01.2030" }\n');
	const needs: Need[] = [
		{ name: 'garlic', quantity: parseQuantity('2%cloves'), optional: false, source: 'A' },
		{ name: 'Tomato', quantity: parseQuantity('200%g'), optional: false, source: 'A' },
		{ name: 'tomatoes', quantity: parseQuantity('0.5%kg'), optional: false, source: 'B' },
		{ name: 'Garlic', quantity: parseQuantity('1%cloves'), optional: true, source: 'B' },
		{ name: 'zucchini', quantity: parseQuantity('1'), optional: false, source: 'B' },
		{ name: 'basil', quantity: null, optional: true, source: 'B' },
		{ name: 'salt', quantity: parseQuantity('1%tsp'), optional: false, source: 'A' },
		{ name: 'olive oil', quantity: null, optional: false, source: 'A' },
		{ name: 'milk', quantity: parseQuantity('1%l'), optional: false, source: 'A' }
	];
	const groups = buildShoppingList(needs, aisle, pantry, new Map([['garlic', true], ['tomato', false]]));

	it('groups by aisle in file order, with Other last', () => {
		expect(groups.map((g) => g.name)).toEqual(['produce', 'dairy', OTHER]);
		expect(groups[0].rows.map((r) => r.name)).toEqual(['tomatoes', 'garlic']);
		expect(groups[2].rows.map((r) => r.name)).toEqual(['basil', 'olive oil', 'salt', 'zucchini']);
	});

	it('adds amounts and keeps optional ones apart', () => {
		const tomatoes = groups[0].rows[0];
		expect(tomatoes.quantities).toEqual([parseQuantity('700%g')]);
		expect(tomatoes.sources).toEqual(['A', 'B']);
		const garlic = groups[0].rows[1];
		expect(garlic.quantities).toEqual([parseQuantity('2%cloves')]);
		expect(garlic.optionalQuantities).toEqual([parseQuantity('1%cloves')]);
		expect(garlic.optionalOnly).toBe(false);
		expect(groups[2].rows[0].optionalOnly).toBe(true);
	});

	it('marks checked and pantry items', () => {
		expect(groups[0].rows[1].checked).toBe(true);
		expect(groups[0].rows[0].checked).toBe(false);
		const other = Object.fromEntries(groups[2].rows.map((r) => [r.name, r.pantry]));
		expect(other).toEqual({ basil: null, 'olive oil': 'in stock', salt: '1 kg', zucchini: null });
	});

	it('matches checked state by any of the names used', () => {
		const [group] = buildShoppingList([needs[1]], aisle, [], new Map([['tomato', true]]));
		expect(group.rows[0].checked).toBe(true);
	});

	it('sorts unknown categories by name', () => {
		const custom = indexAisle(parseAisle('[b]\nx\n[a]\ny\n'));
		const result = buildShoppingList(
			[
				{ name: 'y', quantity: null, optional: false, source: 's' },
				{ name: 'x', quantity: null, optional: false, source: 's' }
			],
			custom,
			[],
			new Map()
		);
		expect(result.map((g) => g.name)).toEqual(['b', 'a']);
	});
});

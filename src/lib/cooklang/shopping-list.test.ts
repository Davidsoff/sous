import { describe, expect, it } from 'vitest';
import { indexAisle, parseAisle } from './aisle';
import { parseMenu, type Menu } from './menu';
import { parsePantry } from './pantry';
import { parseQuantity } from './quantity';
import { parseShoppingList } from './shopping';
import { buildShoppingList, collectNeeds, menuScale, OTHER, referenceFactor, type Need, type ShoppingLoader } from './shopping-list';
import type { ParsedRecipe, RecipeIngredient } from './types';

function ingredient(name: string, quantity: string | null, extra: Partial<RecipeIngredient> = {}): RecipeIngredient {
	return {
		name,
		quantity: parseQuantity(quantity),
		note: null,
		optional: false,
		hidden: false,
		reference: null,
		isReference: false,
		...extra
	};
}

function recipe(
	title: string | null,
	servings: number | null,
	ingredients: RecipeIngredient[],
	custom: Record<string, unknown> = {}
): ParsedRecipe {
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

const fixture = (path: string): ParsedRecipe => recipes[path] ?? recipe('missing', 1, []);

const loader: ShoppingLoader = {
	recipe: async (path) => recipes[path] ?? null,
	menu: async (path) => menus[path] ?? null
};

describe('referenceFactor', () => {
	const pasta = fixture('Pasta');
	it('defaults to the recipe as written', () => {
		expect(referenceFactor(pasta, null)).toEqual({ factor: 1, warning: null });
	});
	it('scales to default servings', () => {
		expect(referenceFactor(pasta, null, 4).factor).toBe(2);
		expect(referenceFactor(fixture('sauces/Tomato Sauce'), null, 3).factor).toBe(3);
	});
	it('multiplies by a plain number', () => {
		expect(referenceFactor(pasta, parseQuantity('3')).factor).toBe(3);
		expect(referenceFactor(pasta, { value: { kind: 'number', value: 3 }, unit: ' ', scalable: true }).factor).toBe(3);
		expect(referenceFactor(pasta, parseQuantity('2-3')).factor).toBe(2);
	});
	it('targets servings', () => {
		expect(referenceFactor(pasta, parseQuantity('6%servings')).factor).toBe(3);
		expect(referenceFactor(pasta, parseQuantity('1%serving')).factor).toBe(0.5);
		expect(referenceFactor(fixture('Loop'), parseQuantity('3%Servings')).factor).toBe(3);
	});
	it('scales by yield in compatible units', () => {
		const sauce = fixture('sauces/Tomato Sauce');
		expect(referenceFactor(sauce, parseQuantity('250%ml')).factor).toBe(0.5);
		expect(referenceFactor(sauce, parseQuantity('1%l')).factor).toBe(2);
		const jars = recipe('Jam', null, [], { yield: ['2%jars', '500%g'] });
		expect(referenceFactor(jars, parseQuantity('4%Jars')).factor).toBe(2);
	});
	it('warns when no yield matches', () => {
		const result = referenceFactor(fixture('sauces/Tomato Sauce'), parseQuantity('200%g'));
		expect(result).toEqual({ factor: 1, warning: 'No yield in g to scale a recipe by' });
		expect(referenceFactor(pasta, parseQuantity('2%cups')).warning).toBe('No yield in cups to scale Pasta by');
		expect(referenceFactor(recipe('Zero', null, [], { yield: '0%ml' }), parseQuantity('2%ml')).factor).toBe(1);
	});
	it('matches yields by dimension or by the same unknown unit', () => {
		const jam = recipe('Jam', null, [], { yield: ['', '2%jars', '500%g'] });
		expect(referenceFactor(jam, parseQuantity('250%g')).factor).toBe(0.5);
		expect(referenceFactor(jam, parseQuantity('3%bottles'))).toEqual({ factor: 1, warning: 'No yield in bottles to scale Jam by' });
	});
	it('matches an unknown unit with other spaces and case', () => {
		const jam = recipe('Jam', null, [], { yield: '2%jars' });
		const loose = { value: { kind: 'number' as const, value: 4 }, unit: ' Jars ', scalable: true };
		expect(referenceFactor(jam, loose).factor).toBe(2);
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
		expect(result.needs.find((n) => n.name === 'bread')).toEqual({
			name: 'bread',
			quantity: parseQuantity('1'),
			optional: false,
			source: 'Plans/Week'
		});
		expect(result.needs.find((n) => n.name === 'lettuce')?.quantity).toEqual(parseQuantity('2'));
	});

	it('reports missing recipes and loops', async () => {
		const result = await collectNeeds(parseShoppingList('./Nope\n./Loop\n'), loader);
		expect(result.missing).toEqual(['Nope']);
		expect(result.warnings).toEqual(['Skipped Loop: it refers back to itself']);
	});

	it('follows references up to eight recipes deep', async () => {
		const chain: Record<string, ParsedRecipe> = {};
		for (let n = 0; n < 10; n++) {
			const name = `R${String(n)}`;
			const next = `R${String(n + 1)}`;
			chain[name] = recipe(name, 1, [ingredient(`food ${String(n)}`, '1'), ingredient(next, '1', { reference: next })]);
		}
		const chainLoader: ShoppingLoader = {
			recipe: async (path) => chain[path] ?? null,
			menu: async (path) => (path === 'Plans/Chain.menu' ? parseMenu('== Monday ==\n@./R0{}') : null)
		};
		for (const list of ['./R0\n', './Plans/Chain.menu\n']) {
			const result = await collectNeeds(parseShoppingList(list), chainLoader);
			expect(result.needs.map((n) => n.name)).toEqual(['food 0', 'food 1', 'food 2', 'food 3', 'food 4', 'food 5', 'food 6', 'food 7']);
			expect(result.warnings).toEqual(['Skipped R8: it refers back to itself']);
		}
	});

	it('names menu items after the menu and selections after the recipe', async () => {
		const plans: ShoppingLoader = {
			recipe: async () => null,
			menu: async (path) => (path === 'Plans/Next.menu' ? parseMenu('---\nservings: lots\n---\n== Monday ==\n@bread{1}\n@./Pasta{}') : null)
		};
		const result = await collectNeeds(parseShoppingList('./Plans/Next.menu\n./Mains/Pasta\n  ? basil\n'), plans);
		expect(result.needs).toEqual([
			{ name: 'bread', quantity: parseQuantity('1'), optional: false, source: 'Plans/Next' },
			{ name: 'basil', quantity: null, optional: true, source: 'Pasta' }
		]);
		expect(result.missing).toEqual(['Pasta', 'Mains/Pasta']);
	});

	it('removes only the final .menu from the menu name', async () => {
		const plans: ShoppingLoader = {
			recipe: async () => null,
			menu: async (path) => (path === 'Old.menu/Week.menu' ? parseMenu('== Monday ==\n@bread{1}') : null)
		};
		const result = await collectNeeds(parseShoppingList('./Old.menu/Week.menu\n'), plans);
		expect(result.needs.map((need) => need.source)).toEqual(['Old.menu/Week']);
	});

	it('uses menu servings only when they are a number', async () => {
		const plans: ShoppingLoader = {
			recipe: (path) => loader.recipe(path),
			menu: async () => parseMenu('---\nservings: lots\n---\n== Monday ==\n@./Pasta{}')
		};
		const result = await collectNeeds(parseShoppingList('./Plans/Odd\n'), plans);
		expect(result.needs.find((n) => n.name === 'spaghetti')?.quantity).toEqual(parseQuantity('200%g'));
	});

	it('multiplies a whole menu by a plain number', async () => {
		const result = await collectNeeds(parseShoppingList('./Plans/Week{2}\n'), loader);
		expect(result.needs.find((n) => n.name === 'spaghetti')?.quantity).toEqual(parseQuantity('800%g'));
		expect(result.needs.find((n) => n.name === 'bread')?.quantity).toEqual(parseQuantity('2'));
		expect(result.needs.find((n) => n.name === 'lettuce')?.quantity).toEqual(parseQuantity('4'));
		expect(result.needs.find((n) => n.name === 'tomatoes')?.quantity).toEqual(parseQuantity('800%g'));
		expect(result.warnings).toEqual([]);
	});

	it('sets the default servings of a menu with %servings', async () => {
		const result = await collectNeeds(parseShoppingList('./Plans/Week{6%servings}\n'), loader);
		expect(result.needs.find((n) => n.name === 'spaghetti')?.quantity).toEqual(parseQuantity('600%g'));
		expect(result.needs.find((n) => n.name === 'bread')?.quantity).toEqual(parseQuantity('1'));
		expect(result.needs.find((n) => n.name === 'lettuce')?.quantity).toEqual(parseQuantity('2'));
	});

	it('warns about a menu amount in another unit and leaves the menu as planned', async () => {
		const result = await collectNeeds(parseShoppingList('./Plans/Week{2%kg}\n'), loader);
		expect(result.needs.find((n) => n.name === 'spaghetti')?.quantity).toEqual(parseQuantity('400%g'));
		expect(result.warnings).toEqual(["Can't scale Plans/Week by kg, only by a number or servings"]);
	});

	it('passes on yield warnings', async () => {
		const result = await collectNeeds(parseShoppingList('./Pasta{2%cups}\n'), loader);
		expect(result.warnings).toEqual(['No yield in cups to scale Pasta by']);
	});
});

describe('menuScale', () => {
	const menu = parseMenu('---\nservings: 4\n---\n== Monday ==\n@./Pasta{}');
	const plain = parseMenu('== Monday ==\n@./Pasta{}');

	it('keeps the menu as planned without an amount', () => {
		expect(menuScale(menu, null, 'W')).toEqual({ scale: 1, servings: 4, warning: null });
		expect(menuScale(plain, null, 'W')).toEqual({ scale: 1, servings: null, warning: null });
		expect(menuScale(menu, parseQuantity('some'), 'W')).toEqual({ scale: 1, servings: 4, warning: null });
	});

	it('multiplies by a number and overrides servings', () => {
		expect(menuScale(menu, parseQuantity('3'), 'W')).toEqual({ scale: 3, servings: 4, warning: null });
		expect(menuScale(menu, { value: { kind: 'number', value: 2 }, unit: ' ', scalable: true }, 'W')).toEqual({
			scale: 2,
			servings: 4,
			warning: null
		});
		expect(menuScale(plain, parseQuantity('2%Servings'), 'W')).toEqual({ scale: 1, servings: 2, warning: null });
		expect(menuScale(menu, parseQuantity('1%serving'), 'W')).toEqual({ scale: 1, servings: 1, warning: null });
	});

	it('warns about other units', () => {
		expect(menuScale(menu, parseQuantity('2%kg'), 'W')).toEqual({
			scale: 1,
			servings: 4,
			warning: "Can't scale W by kg, only by a number or servings"
		});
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
	// Built inside each test so Stryker's active mutant applies to it.
	const build = () => {
		return buildShoppingList(
			needs,
			aisle,
			pantry,
			new Map([
				['garlic', true],
				['tomato', false]
			])
		);
	};

	it('groups by aisle in file order, with Other last', () => {
		const groups = build();
		expect(groups.map((g) => g.name)).toEqual(['produce', 'dairy', OTHER]);
		expect(groups.at(0)!.rows.map((r) => r.name)).toEqual(['tomatoes', 'garlic']);
		expect(groups.at(2)!.rows.map((r) => r.name)).toEqual(['basil', 'olive oil', 'salt', 'zucchini']);
	});

	it('adds amounts and keeps optional ones apart', () => {
		const groups = build();
		const tomatoes = groups.at(0)!.rows.at(0)!;
		expect(tomatoes.quantities).toEqual([parseQuantity('700%g')]);
		expect(tomatoes.sources).toEqual(['A', 'B']);
		const garlic = groups.at(0)!.rows.at(1)!;
		expect(garlic.quantities).toEqual([parseQuantity('2%cloves')]);
		expect(garlic.optionalQuantities).toEqual([parseQuantity('1%cloves')]);
		expect(garlic.optionalOnly).toBe(false);
		expect(groups.at(2)!.rows.at(0)!.optionalOnly).toBe(true);
	});

	it('adds spoons in spoons', () => {
		const spoons: Need[] = [
			{ name: 'oil', quantity: parseQuantity('3%el'), optional: false, source: 'A' },
			{ name: 'oil', quantity: parseQuantity('2%el'), optional: false, source: 'B' }
		];
		const group = buildShoppingList(spoons, aisle, pantry, new Map()).at(0)!;
		expect(group.rows.at(0)!.quantities).toEqual([parseQuantity('5%el')]);
	});

	it('marks checked and pantry items', () => {
		const groups = build();
		expect(groups.at(0)!.rows.at(1)!.checked).toBe(true);
		expect(groups.at(0)!.rows.at(0)!.checked).toBe(false);
		const other = Object.fromEntries(groups.at(2)!.rows.map((r) => [r.name, r.pantry]));
		expect(other).toEqual({ basil: null, 'olive oil': 'in stock', salt: '1 kg', zucchini: null });
	});

	it('matches checked state by any of the names used', () => {
		const group = buildShoppingList([needs.at(1)!], aisle, [], new Map([['tomato', true]])).at(0)!;
		expect(group.rows.at(0)!.checked).toBe(true);
		expect(group.rows.at(0)!.names).toEqual(['tomatoes', 'tomato']);
	});

	it('lists each name merged into a row once', () => {
		const groups = build();
		expect(groups.at(0)!.rows.at(0)!.names).toEqual(['tomatoes', 'tomato']);
		expect(groups.at(0)!.rows.at(1)!.names).toEqual(['garlic']);
		expect(groups.at(2)!.rows.find((r) => r.name === 'olive oil')?.names).toEqual(['olive oil']);
	});

	it('trims names and lists each source once', () => {
		const groups = buildShoppingList(
			[
				{ name: ' basil ', quantity: null, optional: false, source: 'A' },
				{ name: 'basil', quantity: null, optional: false, source: 'A' }
			],
			aisle,
			[],
			new Map()
		);
		expect(groups.at(0)!.rows).toMatchObject([{ name: 'basil', sources: ['A'] }]);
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

import { afterEach, describe, expect, it } from 'vitest';
import type { RecipeStore } from '../store';
import { readWeek } from '../services/plan';
import { seededStore } from '../services/test-store';
import { picnicStatus } from '../supermarket';
import { CODE, EMAIL, NO_PICNIC, PASSWORD, testPicnic } from '../supermarket/test-picnic';
import { alice, git } from '../test-helpers';
import { parseMenu } from '../../cooklang/menu';
import {
	createRecipe,
	freePath,
	pantryAction,
	planAction,
	settingsAction,
	shoppingAction,
	supermarketAction,
	updateRecipe
} from './actions';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function setup(files: Record<string, string> = {}): Promise<RecipeStore> {
	const seeded = await seededStore({ 'Soup.cook': 'Boil @water.\n', 'Mains/Pasta.cook': 'Cook @pasta.\n', ...files });
	cleanups.push(seeded.cleanup);
	return seeded.store;
}

async function pathOf(summary: Promise<{ path: string }>): Promise<string> {
	const result = await summary;
	return result.path;
}

function addMeal(store: RecipeStore, body: Record<string, unknown>) {
	return planAction(store, alice, 'Plans', { action: 'add', date: '2026-12-04', name: 'Rice', ...body });
}

function tooLong(length: number): string {
	return 'x'.repeat(length + 1);
}

describe('recipe actions', () => {
	it('finds free paths', async () => {
		const store = await setup({ 'Soup 2.cook': 'x\n' });
		expect(freePath(store, null, 'Soup')).toBe('Soup 3');
		expect(freePath(store, ' ', 'Bread')).toBe('Bread');
		expect(freePath(store, 'Mains', 'Pasta')).toBe('Mains/Pasta 2');
		expect(freePath(store, '/Desserts/', 'Pie: apple')).toBe('Desserts/Pie apple');
	});

	it('creates recipes from a title, the text or a path', async () => {
		const store = await setup();
		expect(await pathOf(createRecipe(store, alice, { text: 'Mix @flour.', title: 'Bread', folder: 'Baking' }))).toBe('Baking/Bread');
		expect(await pathOf(createRecipe(store, alice, { text: '---\ntitle: Pancakes\n---\nMix @flour.' }))).toBe('Pancakes');
		expect(await pathOf(createRecipe(store, alice, { text: 'Mix @flour.' }))).toBe('Untitled recipe');
		expect(await pathOf(createRecipe(store, alice, { text: 'x', path: 'Exact/Path.cook', message: 'Import' }))).toBe('Exact/Path');
		await expect(createRecipe(store, alice, { text: 'x', path: 'Soup' })).rejects.toMatchObject({ status: 409 });
		await expect(createRecipe(store, alice, { text: ' ' })).rejects.toMatchObject({ status: 400 });
		await expect(createRecipe(store, alice, { text: 'x'.repeat(500_001) })).rejects.toThrow('longer than 500000');
	});

	it('updates and renames recipes, with the given commit message', async () => {
		const store = await setup();
		expect(await pathOf(updateRecipe(store, alice, 'Soup', { text: 'Boil @water{1%l}.' }))).toBe('Soup');
		expect(await pathOf(updateRecipe(store, alice, 'Soup', { text: 'x', path: 'Soups/Soup', message: 'Move' }))).toBe('Soups/Soup');
		expect(store.exists('Soup')).toBe(false);
		await expect(updateRecipe(store, alice, 'Soups/Soup', { text: 'x'.repeat(500_001) })).rejects.toThrow(
			'"text" is longer than 500000 characters'
		);
		{
			const store = await setup();
			await createRecipe(store, alice, { text: 'x', title: 'Bread', message: 'Import Bread' });
			await updateRecipe(store, alice, 'Bread', { text: 'y', message: 'Tweak Bread' });
			const history = await store.history('Bread');
			expect(history.map((h) => h.message)).toEqual(['Tweak Bread', 'Import Bread']);
		}
	});
});

describe('shopping actions', () => {
	it('dispatches every action', async () => {
		const store = await setup();
		await shoppingAction(store, alice, { action: 'add-recipes', recipes: [{ path: 'Soup', quantity: 2 }, { path: 'Mains/Pasta' }] });
		const { entries } = await shoppingAction(store, alice, { action: 'add-items', items: ['milk', 'x'.repeat(400)] });
		const list = await store.readData('.shopping-list');
		expect(list.split('\n', 4).at(3)).toHaveLength(300);
		await shoppingAction(store, alice, { action: 'update', ref: entries[1]!.ref, quantity: '3' });
		await shoppingAction(store, alice, { action: 'remove', ref: entries[3]!.ref });
		expect(await store.readData('.shopping-list')).toBe('./Soup{2}\n./Mains/Pasta{3}\nmilk\n');
		await shoppingAction(store, alice, { action: 'add-items', items: ['eggs'] });
		await shoppingAction(store, alice, { action: 'remove-loose-item', key: 'eggs' });
		expect(await store.readData('.shopping-list')).toBe('./Soup{2}\n./Mains/Pasta{3}\nmilk\n');
		const moved = await shoppingAction(store, alice, { action: 'move-to-aisle', key: 'milk', aisle: 'dairy' });
		expect(moved.aisles.find((aisle) => aisle.name === 'dairy')?.items.map((item) => item.name)).toEqual(['milk']);
		expect(await store.readData('config/aisle.conf')).toBe('[dairy]\nmilk\n');
		const milk = async (checked: boolean) => {
			const view = await shoppingAction(store, alice, { action: 'check', key: 'milk', checked });
			return view.aisles.flatMap((aisle) => aisle.items).find((item) => item.name === 'milk')?.checked;
		};
		expect(await milk(true)).toBe(true);
		expect(await milk(false)).toBe(false);
		await milk(true);
		const view = await shoppingAction(store, alice, { action: 'remove-checked' });
		expect(view.entries.map((entry) => entry.label)).toEqual(['Soup', 'Pasta']);
		expect(await store.readData('.shopping-list')).toBe('./Soup{2}\n./Mains/Pasta{3}\n');
		await store.update(alice, (tx) =>
			tx.write('.shopping-in-basket', '+ picnic water{1%l}\n+ albert-heijn water{1%l}\n+ albert-heijn pasta\n', 'Fill')
		);
		const inBasket = async (body: Record<string, unknown>) => {
			const { inBasket: items } = await shoppingAction(store, alice, body);
			return items.map((item) => item.name);
		};
		expect(await inBasket({ action: 'put-back', key: 'water' })).toEqual(['pasta']);
		expect(await inBasket({ action: 'order-arrived', supermarket: 'albert-heijn' })).toEqual([]);
		expect(await store.readData('.shopping-checked')).toBe('+ pasta\n');
		const cleared = await shoppingAction(store, alice, { action: 'clear' });
		expect(cleared.entries).toEqual([]);
		expect(await store.readData('.shopping-list')).toBe('');
	});

	it('rejects bad requests', async () => {
		const store = await setup();
		await expect(shoppingAction(store, alice, { action: 'nope' })).rejects.toThrow('"action" must be one of');
		await expect(shoppingAction(store, alice, { action: 'add-recipes', recipes: [] })).rejects.toThrow(
			'"recipes" must list 1 to 100 recipes'
		);
		await expect(shoppingAction(store, alice, { action: 'add-recipes', recipes: 'Soup' })).rejects.toThrow('1 to 100');
		await expect(
			shoppingAction(store, alice, { action: 'add-recipes', recipes: Array.from({ length: 101 }, () => ({ path: 'Soup' })) })
		).rejects.toThrow('1 to 100');
		await expect(shoppingAction(store, alice, { action: 'add-recipes', recipes: ['Soup'] })).rejects.toThrow(
			'Each recipe must be a JSON object'
		);
		await expect(shoppingAction(store, alice, { action: 'remove', index: 0 })).rejects.toThrow('"ref" must be text');
		await expect(shoppingAction(store, alice, { action: 'remove-loose-item', names: ['milk'] })).rejects.toThrow('"key" must be text');
		await expect(shoppingAction(store, alice, { action: 'check', key: ' ', checked: true })).rejects.toThrow('"key" is empty');
		await expect(shoppingAction(store, alice, { action: 'move-to-aisle', aisle: 'dairy' })).rejects.toThrow('"key" must be text');
		await expect(shoppingAction(store, alice, { action: 'check', key: 'x'.repeat(1001) })).rejects.toThrow(
			'"key" is longer than 1000 characters'
		);
		await expect(shoppingAction(store, alice, { action: 'check', key: 'milk', checked: true })).rejects.toMatchObject({
			message: 'That item is no longer on the list',
			status: 404
		});
	});
});

async function soupReference(store: RecipeStore, date: string): Promise<string> {
	const { days } = await readWeek(store, 'Plans', '2026-W49');
	const dishes = days.find((day) => day.date === date)!.meals.flatMap((meal) => meal.entries);
	return dishes.find((dish) => dish.path === 'Soup')!.ref;
}

describe('plan actions', () => {
	it('adds recipes and other food, moves and removes them', async () => {
		const store = await setup();
		await planAction(store, alice, 'Plans', { action: 'add', date: '2026-12-04', label: 'Dinner', path: 'Soup', quantity: '4%servings' });
		await planAction(store, alice, 'Plans', { action: 'add', date: '2026-12-04', name: 'take-out @{pizza},\n' });
		await planAction(store, alice, 'Plans', {
			action: 'move',
			ref: await soupReference(store, '2026-12-04'),
			toDate: '2026-12-05',
			toLabel: 'Lunch'
		});
		expect(await store.readData('Plans/2026-W49.menu')).toContain(
			'== Friday (2026-12-04) ==\n\n@take-out   pizza{}\n\n== Saturday (2026-12-05) ==\n\nLunch: @./Soup{4%servings}\n'
		);
		await planAction(store, alice, 'Plans', { action: 'remove', ref: await soupReference(store, '2026-12-05') });
		expect(await store.readData('Plans/2026-W49.menu')).not.toContain('Soup');
		await expect(planAction(store, alice, 'Plans', { action: 'add', date: '2026-12-04' })).rejects.toThrow('"name" must be text');
		await planAction(store, alice, 'Plans', { action: 'add', date: '2026-12-04', name: '@milk,' });
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toMatch(/; Plan milk on Friday 2026-12-04$/v);
	});

	it('sets and removes dinner servings for a week and a day', async () => {
		const store = await setup();
		await planAction(store, alice, 'Plans', { action: 'set-dinner-servings', week: '2026-W50', servings: 3 });
		await planAction(store, alice, 'Plans', { action: 'set-dinner-servings', week: '2026-W50', date: '2026-12-11', servings: 100 });
		await planAction(store, alice, 'Plans', { action: 'set-dinner-servings', week: '2026-W50', date: '2026-12-09', servings: 1 });
		expect(await store.readData('Plans/2026-W50.menu')).toContain(
			'dinner servings: 3\ndinner servings by day:\n  2026-12-09: 1\n  2026-12-11: 100\n'
		);
		await planAction(store, alice, 'Plans', { action: 'set-dinner-servings', week: '2026-W50', date: '2026-12-11', servings: null });
		await planAction(store, alice, 'Plans', { action: 'set-dinner-servings', week: '2026-W50', date: '2026-12-09' });
		await planAction(store, alice, 'Plans', { action: 'set-dinner-servings', week: '2026-W50', date: '', servings: 5 });
		expect(await store.readData('Plans/2026-W50.menu')).toBe('---\ntitle: Week 50, 2026\ndinner servings: 5\n---\n\n');
		const set = (body: Record<string, unknown>) =>
			planAction(store, alice, 'Plans', { action: 'set-dinner-servings', week: '2026-W50', ...body });
		await expect(set({ servings: 0 })).rejects.toThrow('"servings" must be a whole number of at least 1');
		await expect(set({ servings: 2.5 })).rejects.toThrow('"servings" must be a whole number of at least 1');
		await expect(set({ servings: '3' })).rejects.toThrow('"servings" must be a whole number of at least 1');
		await expect(set({ servings: 101 })).rejects.toThrow('"servings" must be 100 or less');
		await expect(set({ week: '2026-W50x', servings: 3 })).rejects.toThrow('"week" is longer than 8');
		await expect(set({ week: undefined, servings: 3 })).rejects.toThrow('"week" must be text');
		await expect(set({ week: '2026-W54', servings: 3 })).rejects.toThrow('"week" must be a week that exists, like 2026-W49');
		await expect(set({ date: '2026-12-110', servings: 3 })).rejects.toThrow('"date" is longer than 10');
	});
});

describe('plan input checks', () => {
	it('refuses a meal name that the menu file cannot keep, before it writes', async () => {
		const store = await setup();
		const cases: [string, string][] = [
			['D'.repeat(101), 'The meal name is longer than 100 characters.'],
			['Tea: late', 'The meal name cannot contain @ or :.'],
			['Tea @ home', 'The meal name cannot contain @ or :.'],
			['Tea\nlate', 'The meal name must be one line of text.'],
			['= Tea', 'The meal name cannot start with = or -.']
		];
		for (const [label, message] of cases) {
			await expect(addMeal(store, { label })).rejects.toThrow(`"label": ${message}`);
			const move = planAction(store, alice, 'Plans', {
				action: 'move',
				ref: '2026-12-04.soup',
				toDate: '2026-12-05',
				toLabel: label
			});
			await expect(move).rejects.toThrow(`"toLabel": ${message}`);
		}
		await expect(addMeal(store, { label: 'D'.repeat(1001) })).rejects.toThrow('"label" is longer than 1000 characters');
		expect(await store.readData('Plans/2026-W49.menu')).toBe('');
	});

	it('keeps every accepted meal name, and refuses impossible dates and weeks with status 400 before it writes', async () => {
		const store = await setup();
		const call = (body: Record<string, unknown>) => planAction(store, alice, 'Plans', body);
		for (const date of ['2026-02-31', '2027-02-29', '2026-00-10', '2026-13-01', '2026-99-99', '2026-12-4']) {
			await expect(addMeal(store, { date })).rejects.toMatchObject({ status: 400, message: '"date" must be a real date like 2026-12-04' });
			await expect(call({ action: 'move', ref: '2026-12-04.soup', toDate: date })).rejects.toThrow('"toDate" must be a real date');
			await expect(call({ action: 'set-dinner-servings', week: '2026-W49', date, servings: 2 })).rejects.toThrow(
				'"date" must be a real date'
			);
		}
		for (const week of ['2026-W00', '2026-W54', '2026-W99', '2025-W53', '2026-49']) {
			await expect(call({ action: 'set-dinner-servings', week, servings: 2 })).rejects.toMatchObject({
				status: 400,
				message: '"week" must be a week that exists, like 2026-W49'
			});
		}
		expect(await store.readData('Plans/2026-W49.menu')).toBe('');
		await addMeal(store, { date: '2028-02-29' });
		await call({ action: 'set-dinner-servings', week: '2026-W53', servings: 2 });
		expect(await store.readData('Plans/2028-W09.menu')).toContain('== Tuesday (2028-02-29) ==');
		expect(await store.readData('Plans/2026-W53.menu')).toContain('dinner servings: 2');
		{
			const store = await setup();
			const names = ['A'.repeat(60), 'B'.repeat(61), 'C'.repeat(100), 'Pre-dinner snack', '  Brunch  '];
			for (const label of names) await addMeal(store, { label });
			const week = parseMenu(await store.readData('Plans/2026-W49.menu'));
			expect(week.days.at(0)?.meals.map((meal) => meal.label)).toEqual(names.map((name) => name.trim()));
		}
	});
});

describe('pantry actions', () => {
	it('saves, deletes and sorts into aisles', async () => {
		const store = await setup();
		await pantryAction(store, alice, {
			action: 'save',
			item: { name: 'rice', section: 'dry', quantity: '1%kg', low: '200%g', expire: '2027-01-01', bought: '01.12.2026' }
		});
		await pantryAction(store, alice, {
			action: 'save',
			item: { name: 'basmati', section: 'dry', quantity: '1%kg' },
			original: { name: 'rice', section: 'dry' }
		});
		expect(await store.readData('config/pantry.conf')).toBe('[dry]\nbasmati = "1%kg"\n');
		await pantryAction(store, alice, { action: 'delete', name: 'basmati', section: 'dry' });
		expect(await store.readData('config/pantry.conf')).toBe('');
		await pantryAction(store, alice, { action: 'aisles', text: '' });
		await pantryAction(store, alice, { action: 'set-aisle', ingredient: 'milk', aisle: 'dairy' });
		expect(await store.readData('config/aisle.conf')).toBe('[dairy]\nmilk\n');
		await expect(pantryAction(store, alice, { action: 'save', item: { name: 'x', section: 'y', expire: 'soon' } })).rejects.toThrow(
			'"expire" must be a real date like 2026-12-04 or 04.12.2026'
		);
		await expect(pantryAction(store, alice, { action: 'save' })).rejects.toThrow('"name" must be text');
		await expect(pantryAction(store, alice, { action: 'save', item: { name: 'x', section: 'y' }, original: 'x' })).rejects.toThrow(
			'"original" must be a JSON object'
		);
		await expect(pantryAction(store, alice, { action: 'save', item: 'x' })).rejects.toThrow('"item" must be a JSON object');
	});
});

describe('settings actions', () => {
	it('sets pantry subtraction as the user, and rejects a bad mode or action without writing', async () => {
		const store = await setup();
		const picnic = await testPicnic();
		await settingsAction(store, picnic, alice, { action: 'set-pantry-subtraction', mode: 'subtract' });
		expect(await store.readData('config/sous.toml')).toBe('pantry_subtraction = "subtract"\n');
		expect(git(store.root, 'log', '-1', '--format=%an|%s').trim()).toBe('Alice|Turn on pantry subtraction');
		{
			const store = await setup();
			for (const mode of ['hide', '', null, true, undefined]) {
				await expect(settingsAction(store, picnic, alice, { action: 'set-pantry-subtraction', mode })).rejects.toMatchObject({
					status: 400,
					message: '"mode" must be one of: show, subtract'
				});
			}
			await expect(settingsAction(store, picnic, alice, { action: 'set-theme', mode: 'show' })).rejects.toMatchObject({ status: 400 });
			expect(store.dataExists('config/sous.toml')).toBe(false);
		}
	});

	it('turns a supermarket on and off, and rejects a wrong supermarket or value', async () => {
		const store = await setup();
		const picnic = await testPicnic();
		const set = (supermarket: string, on: unknown) => settingsAction(store, picnic, alice, { action: 'set-supermarket', supermarket, on });
		await expect(set('aldi', true)).rejects.toMatchObject({ status: 400, message: '"supermarket" must be one of: albert-heijn, picnic' });
		await expect(set('albert-heijn', 'yes')).rejects.toMatchObject({ status: 400, message: '"on" must be true or false' });
		expect(store.dataExists('config/sous.toml')).toBe(false);
		await set('albert-heijn', true);
		expect(await store.readData('config/sous.toml')).toBe('supermarkets = [ "albert-heijn" ]\n');
		await set('albert-heijn', false);
		expect(await store.readData('config/sous.toml')).toBe('\n');
		await settingsAction(store, picnic, alice, { action: 'set-prefer-organic', on: true });
		expect(await store.readData('config/sous.toml')).toBe('prefer_organic = true\n');
	});

	it('connects and disconnects Picnic, and keeps the spaces of the password only', async () => {
		const store = await setup({ 'config/sous.toml': 'supermarkets = ["picnic"]\n' });
		const picnic = await testPicnic();
		const steps = [
			[{ action: 'connect-picnic', email: ` ${EMAIL} `, password: PASSWORD }, 'code-sent'],
			[{ action: 'confirm-picnic-code', code: ` ${CODE.slice(0, 3)} ${CODE.slice(3)}\n` }, 'connected'],
			[{ action: 'disconnect-picnic' }, 'disconnected']
		] as const;
		for (const [body, state] of steps) {
			await settingsAction(store, picnic, alice, body);
			expect(picnicStatus(picnic).state).toBe(state);
		}
	});
});

const productFile = async () => ({ products: new Map([['7', { id: '7', name: 'AH Rijst', packSize: '1 kg' }]]), problem: null });

describe('supermarket actions', () => {
	it('matches a product, searches products, fills the basket and confirms the fill', async () => {
		const store = await setup({ 'config/sous.toml': 'supermarkets = ["albert-heijn"]\n', '.shopping-list': 'rice{1%kg}\n' });
		const act = (body: Record<string, unknown>) =>
			supermarketAction(store, { productFile, picnic: NO_PICNIC }, alice, 'albert-heijn', body);
		const address = 'https://www.ah.nl/producten/product/wi1/rijst';
		expect(await act({ action: 'match', key: 'rice', address })).toMatchObject({
			items: [{ key: 'rice', product: { id: '1', name: 'Rijst' } }]
		});
		expect(await act({ action: 'set-never-here', key: 'rice', neverHere: true })).toMatchObject({ items: [{ neverHere: true }] });

		expect(await act({ action: 'search', key: 'rice', words: 'rijst' })).toMatchObject({ products: [{ id: '7' }] });
		expect(await act({ action: 'accept', key: 'rice', productId: '7' })).toMatchObject({ items: [{ product: { name: 'AH Rijst' } }] });

		const item = { key: 'rice', quantities: ['1%kg'], optionalQuantities: [], productId: '1', packCount: 99 };
		expect(await act({ action: 'fill', items: [item] })).toEqual({
			links: [{ url: 'https://www.ah.nl/mijnlijst/add-multiple?p=1:99', productIds: ['1'] }]
		});
		const needed = { key: 'rice', quantities: ['1%kg'], optionalQuantities: [] };
		for (const [body, message] of [
			[{ action: 'order' }, '"action" must be one of: match, accept, search, set-never-here, fill, confirm'],
			[{ action: 'accept', key: 'rice', productId: tooLong(100) }, '"productId" is longer than 100 characters'],
			[{ action: 'search', key: 'rice', words: tooLong(200) }, '"words" is longer than 200 characters'],
			[{ action: 'confirm', items: [] }, '"items" must list 1 to 2000 items'],
			[{ action: 'confirm', items: [1] }, 'Each item must be a JSON object'],
			[{ action: 'confirm', items: [{ ...needed, key: tooLong(1000) }] }, '"key" is longer than 1000 characters'],
			[{ action: 'set-never-here', key: 'rice', neverHere: 1 }, '"neverHere" must be true or false'],
			[{ action: 'match', key: 'rice', address: tooLong(2000) }, '"address" is longer than 2000 characters'],
			[{ action: 'fill' }, '"items" must list 1 to 2000 items'],
			[{ action: 'fill', items: [] }, '"items" must list 1 to 2000 items'],
			[{ action: 'fill', items: Array.from({ length: 2001 }, () => item) }, '"items" must list 1 to 2000 items'],
			[{ action: 'fill', items: Array.from({ length: 2000 }, () => item) }, /^The shopping list changed/v],
			[{ action: 'fill', items: [1] }, 'Each item must be a JSON object'],
			[{ action: 'fill', items: [{ ...item, quantities: '1%kg' }] }, '"quantities" must be a list of text'],
			[{ action: 'fill', items: [{ ...item, optionalQuantities: null }] }, '"optionalQuantities" must be a list of text'],
			[{ action: 'fill', items: [{ ...item, productId: tooLong(100) }] }, '"productId" is longer than 100 characters'],
			[{ action: 'fill', items: [{ ...item, productId: null }] }, 'Select at least one item'],
			[{ action: 'fill', items: [{ ...item, packCount: 0 }] }, '"packCount" must be a whole number of at least 1'],
			[{ action: 'fill', items: [{ ...item, packCount: 100 }] }, '"packCount" must be 99 or less']
		] as const) {
			await expect(act(body), JSON.stringify(body).slice(0, 100)).rejects.toThrow(message);
		}
		expect(await act({ action: 'confirm', items: [needed] })).toMatchObject({ items: [] });
		expect(await store.readData('.shopping-in-basket')).toBe('+ albert-heijn rice{1%kg}\n');
	});
});

describe('field limits', () => {
	const cases: [string, (store: RecipeStore) => Promise<unknown>, string][] = [
		[
			'Picnic email',
			async (s) => settingsAction(s, await testPicnic(), alice, { action: 'connect-picnic', email: tooLong(320), password: 'x' }),
			'"email" is longer than 320'
		],
		[
			'Picnic password',
			async (s) => settingsAction(s, await testPicnic(), alice, { action: 'connect-picnic', email: 'x', password: tooLong(1000) }),
			'"password" is longer than 1000'
		],
		[
			'Picnic code',
			async (s) => settingsAction(s, await testPicnic(), alice, { action: 'confirm-picnic-code', code: tooLong(20) }),
			'"code" is longer than 20'
		],
		['create path', (s) => createRecipe(s, alice, { text: 'x', path: tooLong(1000) }), '"path" is longer than 1000'],
		['create title', (s) => createRecipe(s, alice, { text: 'x', title: tooLong(300) }), '"title" is longer than 300'],
		['create folder', (s) => createRecipe(s, alice, { text: 'x', folder: tooLong(800) }), '"folder" is longer than 800'],
		['create message', (s) => createRecipe(s, alice, { text: 'x', message: tooLong(500) }), '"message" is longer than 500'],
		['update path', (s) => updateRecipe(s, alice, 'Soup', { text: 'x', path: tooLong(1000) }), '"path" is longer than 1000'],
		['update message', (s) => updateRecipe(s, alice, 'Soup', { text: 'x', message: tooLong(500) }), '"message" is longer than 500'],
		[
			'shopping supermarket',
			(s) => shoppingAction(s, alice, { action: 'order-arrived', supermarket: tooLong(100) }),
			'"supermarket" is longer than 100'
		],
		[
			'shopping recipe path',
			(s) => shoppingAction(s, alice, { action: 'add-recipes', recipes: [{ path: tooLong(1000) }] }),
			'"path" is longer than 1000'
		],
		['plan date', (s) => planAction(s, alice, 'Plans', { action: 'add', date: tooLong(10), name: 'x' }), '"date" is longer than 10'],
		[
			'plan label',
			(s) => planAction(s, alice, 'Plans', { action: 'add', date: '2026-12-04', label: tooLong(100), name: 'x' }),
			'"label": The meal name is longer than 100 characters.'
		],
		[
			'plan path',
			(s) => planAction(s, alice, 'Plans', { action: 'add', date: '2026-12-04', path: tooLong(1000) }),
			'"path" is longer than 1000'
		],
		[
			'plan name',
			(s) => planAction(s, alice, 'Plans', { action: 'add', date: '2026-12-04', name: tooLong(200) }),
			'"name" is longer than 200'
		],
		['plan remove ref', (s) => planAction(s, alice, 'Plans', { action: 'remove', ref: tooLong(100) }), '"ref" is longer than 100'],
		[
			'plan move ref',
			(s) => planAction(s, alice, 'Plans', { action: 'move', ref: tooLong(100), toDate: '2026-12-05' }),
			'"ref" is longer than 100'
		],
		[
			'plan move toDate',
			(s) => planAction(s, alice, 'Plans', { action: 'move', ref: '2026-12-04.soup', toDate: tooLong(10) }),
			'"toDate" is longer than 10'
		],
		[
			'plan move toLabel',
			(s) => {
				return planAction(s, alice, 'Plans', {
					action: 'move',
					ref: '2026-12-04.soup',
					toDate: '2026-12-05',
					toLabel: tooLong(100)
				});
			},
			'"toLabel": The meal name is longer than 100 characters.'
		],
		[
			'pantry name',
			(s) => pantryAction(s, alice, { action: 'save', item: { name: tooLong(200), section: 'y' } }),
			'"name" is longer than 200'
		],
		[
			'pantry section',
			(s) => pantryAction(s, alice, { action: 'save', item: { name: 'x', section: tooLong(100) } }),
			'"section" is longer than 100'
		],
		[
			'pantry expire',
			(s) => pantryAction(s, alice, { action: 'save', item: { name: 'x', section: 'y', expire: tooLong(20) } }),
			'"expire" is longer than 20'
		],
		[
			'pantry original name',
			(s) => pantryAction(s, alice, { action: 'save', item: { name: 'x', section: 'y' }, original: { name: tooLong(200), section: 'y' } }),
			'"name" is longer than 200'
		],
		[
			'pantry original section',
			(s) => pantryAction(s, alice, { action: 'save', item: { name: 'x', section: 'y' }, original: { name: 'x', section: tooLong(100) } }),
			'"section" is longer than 100'
		],
		[
			'pantry delete name',
			(s) => pantryAction(s, alice, { action: 'delete', name: tooLong(200), section: 'y' }),
			'"name" is longer than 200'
		],
		[
			'pantry delete section',
			(s) => pantryAction(s, alice, { action: 'delete', name: 'x', section: tooLong(100) }),
			'"section" is longer than 100'
		],
		[
			'aisle ingredient',
			(s) => pantryAction(s, alice, { action: 'set-aisle', ingredient: tooLong(200), aisle: 'y' }),
			'"ingredient" is longer than 200'
		],
		[
			'shopping aisle name',
			(s) => shoppingAction(s, alice, { action: 'move-to-aisle', key: 'x', aisle: tooLong(100) }),
			'"aisle" is longer than 100'
		],
		[
			'aisle name',
			(s) => pantryAction(s, alice, { action: 'set-aisle', ingredient: 'x', aisle: tooLong(100) }),
			'"aisle" is longer than 100'
		]
	];

	it('limits the length of every text field', async () => {
		const store = await setup();
		for (const [name, run, message] of cases) await expect(run(store), name).rejects.toThrow(message);
	});
});

describe('action details', () => {
	it('accepts up to 100 recipes at once', async () => {
		const store = await setup();
		await shoppingAction(store, alice, { action: 'add-recipes', recipes: Array.from({ length: 100 }, () => ({ path: 'Soup' })) });
		expect(await store.readData('.shopping-list')).toContain('./Soup');
	});

	it('stores every pantry field and checks dates strictly', async () => {
		const store = await setup();
		await pantryAction(store, alice, {
			action: 'save',
			item: { name: 'rice', section: 'dry', quantity: '1%kg', low: '200%g', expire: ' 2027-01-01 ', bought: '1.12.2026' },
			original: null
		});
		const config = await store.readData('config/pantry.conf');
		expect(config).toContain('low = "200%g"');
		expect(config).toContain('expire = "2027-01-01"');
		expect(config).toContain('bought = "1.12.2026"');
		for (const expire of [
			'x2027-01-01',
			'2026-12-011.1.2027',
			'2027-01-01x',
			'2026-02-31',
			'31.02.2026',
			'29.02.2027',
			'2026-13-01',
			'00.01.2026'
		]) {
			await expect(pantryAction(store, alice, { action: 'save', item: { name: 'x', section: 'y', expire } })).rejects.toThrow(
				'"expire" must be a real date like 2026-12-04 or 04.12.2026'
			);
		}
	});

	it('saves the aisle file as written', async () => {
		const store = await setup();
		await pantryAction(store, alice, { action: 'aisles', text: '[produce]\ntomato\n' });
		expect(await store.readData('config/aisle.conf')).toBe('[produce]\ntomato\n');
	});
});

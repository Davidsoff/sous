import { afterEach, describe, expect, it } from 'vitest';
import { addQuantities, quantityText } from '../../cooklang/quantity';
import type { ShoppingItem, ShoppingUse, ShoppingView } from '../../cooklang/shopping-view';
import type { Quantity } from '../../cooklang/types';
import { holdRead, seededStore } from '../services/test-store';
import type { RecipeStore } from '../store';
import { alice, directoryOf, git } from '../test-helpers';
import {
	addLooseItems,
	addRecipes,
	check,
	clear,
	markInBasket,
	recordInBasket,
	moveToAisle,
	orderArrived,
	putBack,
	removeChecked,
	removeEntry,
	removeLooseItem,
	setQuantity,
	shoppingView,
	uncheck
} from '.';

const bob = { name: 'Bob', email: 'bob@test' };
const TODAY = new Date('2026-12-12T00:00:00Z');

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
	await cleanup?.();
	cleanup = null;
});

async function bare(files: Record<string, string>): Promise<RecipeStore> {
	await cleanup?.();
	const seeded = await seededStore(files);
	cleanup = seeded.cleanup;
	return seeded.store;
}

async function setup(files: Record<string, string> = {}): Promise<RecipeStore> {
	return bare({
		'Pasta.cook': '---\ntitle: Pasta\nservings: 2\n---\nCook @spaghetti{200%g} with @courgette{1}.\n',
		'Soup.cook': '---\nservings: 4\n---\nBoil @water{1%l} with @salt and @carrots{4}.\n',
		'Plans/2026-W49.menu': '== Monday (2026-11-30) ==\nDinner: @./Pasta{4%servings}, @bread{1}\n',
		'config/aisle.conf': '[produce]\nzucchini|courgette\ncarrots\n\n[pantry]\nsalt\n',
		'config/pantry.conf': '[pantry]\nsalt = "1%kg"\n',
		...files
	});
}

// Recipes for the amounts: a sub-recipe, optional and hidden ingredients, and a loop.
const kitchen = {
	'Pasta.cook':
		'---\ntitle: Pasta\nservings: 2\n---\nCook @spaghetti{200%g} with @salt{=1%tsp}, @?parmesan{50%g}, @-water{2%l} and @./sauces/Tomato Sauce{1}.\n',
	'sauces/Tomato Sauce.cook': 'Simmer @tomatoes{400%g} and @garlic{2%cloves}.\n',
	'Salad.cook': '---\ntitle: Salad\nservings: 4\n---\nToss @lettuce{1} with @Garlic{1%clove}.\n',
	'Loop.cook': '---\ntitle: Loop\nservings: 1\n---\nUse @./Loop{1}.\n',
	'Plans/Week.menu': '---\nservings: 4\n---\n== Monday ==\nDinner: @./Pasta{}, @bread{1}\n\n== Tuesday ==\n@./Salad{2}\n'
};

async function viewOf(files: Record<string, string>, today = TODAY): Promise<ShoppingView> {
	return shoppingView(await bare({ ...kitchen, ...files }), today);
}

const items = (view: ShoppingView): ShoppingItem[] => view.aisles.flatMap((aisle) => aisle.items);
const item = (view: ShoppingView, name: string) => items(view).find((each) => each.name === name);
const amounts = (view: ShoppingView, name: string) => item(view, name)?.quantities;
const names = (list: { name: string }[]) => list.map((each) => each.name);
const lastCommit = (store: RecipeStore) => git(directoryOf(store), 'log', '-1', '--format=%s').trim();
const grams = (value: number) => ({ value: { kind: 'number', value }, unit: 'g', scalable: true });
const count = (value: number) => ({ value: { kind: 'number' as const, value }, unit: null, scalable: true });

async function referenceAt(store: RecipeStore, index: number): Promise<string> {
	const { entries } = await shoppingView(store);
	return entries[index]!.ref;
}

describe('list entries', () => {
	it('adds recipes, week menus and loose items, also at the same time, and returns the view of each change', async () => {
		const store = await setup();
		await addRecipes(store, alice, [
			{ path: 'Soup', quantity: count(2) },
			{ path: 'Plans/2026-W49.menu', quantity: null }
		]);
		await addRecipes(store, alice, [{ path: 'Plans/2026-W49.menu', quantity: null }]);
		const view = await addLooseItems(store, alice, ['2 l milk', '  ', 'carrots']);
		expect(view.entries).toEqual([
			{
				ref: expect.any(String) as string,
				kind: 'recipe',
				path: 'Soup',
				label: 'Soup',
				quantity: count(2),
				amount: { countOf: 'servings', count: 8, text: '8 servings' },
				found: true,
				readable: true
			},
			{
				ref: expect.any(String) as string,
				kind: 'menu',
				path: 'Plans/2026-W49.menu',
				label: '2026-W49',
				quantity: null,
				amount: null,
				found: true,
				readable: true
			},
			{
				ref: expect.any(String) as string,
				kind: 'item',
				path: null,
				label: 'milk',
				quantity: { value: { kind: 'number', value: 2 }, unit: 'l', scalable: true },
				amount: null,
				found: true,
				readable: true
			},
			{
				ref: expect.any(String) as string,
				kind: 'item',
				path: null,
				label: 'carrots',
				quantity: null,
				amount: null,
				found: true,
				readable: true
			}
		]);
		expect(view.aisles.map((aisle) => [aisle.name, names(aisle.items)])).toEqual([
			['produce', ['zucchini', 'carrots']],
			['pantry', ['salt']],
			['Other', ['bread', 'milk', 'spaghetti', 'water']]
		]);
		expect(item(view, 'carrots')).toMatchObject({ sources: ['Soup'], loose: true });
		expect(item(view, 'milk')).toMatchObject({ sources: [], loose: true });
		expect(item(view, 'spaghetti')?.loose).toBe(false);
		expect(amounts(view, 'spaghetti')).toEqual([grams(400)]);
		expect(item(view, 'salt')?.pantry).toBe('1 kg');
		expect(git(directoryOf(store), 'log', '--format=%s').split('\n', 1)[0]).toBe('Merge shopping check-offs from every device');
		await store.flush();
		expect(lastCommit(store)).toBe('Add Soup, 2026-W49 to the shopping list; Add milk, carrots to the shopping list');
		expect(await store.readData('.shopping-list')).toBe('./Soup{2}\n./Plans/2026-W49.menu\nmilk{2%l}\ncarrots\n');
		{
			const store = await setup();
			await addLooseItems(store, alice, ['Plans/2026-W49.menu']);
			const view = await addRecipes(store, alice, [{ path: 'Plans/2026-W49.menu', quantity: null }]);
			expect(view.entries.map((e) => e.kind)).toEqual(['item', 'menu']);
			expect(await store.readData('.shopping-list')).toBe('Plans/2026-W49.menu\n./Plans/2026-W49.menu\n');
		}
		{
			const store = await setup({ '.shopping-list': 'apples\n' });
			// A check-off reads the list once to find the shopping item, so the second read is the first read of its view.
			const { reached, release } = holdRead(store, '.shopping-list', 1);
			const first = check(store, alice, 'apples');
			await reached;
			const second = uncheck(store, bob, 'apples');
			// Under the lock the second change waits for the first, so it cannot finish before the release.
			await Promise.race([second, new Promise((resolve) => setTimeout(resolve, 500))]);
			release();
			const [mine, theirs] = await Promise.all([first, second]);
			expect(mine.aisles).toMatchObject([{ items: [{ name: 'apples', checked: true }] }]);
			expect(theirs.aisles).toMatchObject([{ items: [{ name: 'apples', checked: false }] }]);
		}
		{
			const store = await setup({ '.shopping-list': './Soup\nmilk\n' });
			const changes = [
				() => addRecipes(store, alice, [{ path: 'Pasta', quantity: null }]),
				() => addLooseItems(store, alice, ['2 eggs']),
				async () => setQuantity(store, alice, await referenceAt(store, 0), count(2)),
				() => check(store, alice, 'carrots'),
				() => uncheck(store, alice, 'carrots'),
				() => check(store, alice, 'milk'),
				() => removeChecked(store, alice),
				() => removeLooseItem(store, alice, 'eggs'),
				async () => removeEntry(store, alice, await referenceAt(store, 1)),
				() => clear(store, alice)
			];
			for (const change of changes) {
				const view = await change();
				expect(view).toMatchObject(await shoppingView(store));
			}
			const last = await shoppingView(store);
			expect(last.entries).toEqual([]);
		}
		{
			const store = await setup({ '.shopping-list': '' });
			const { reached, release } = holdRead(store, '.shopping-list');
			const first = addLooseItems(store, alice, ['apples']);
			await reached;
			const second = addLooseItems(store, bob, ['bananas']);
			release();
			const [mine, theirs] = await Promise.all([first, second]);
			expect(names(items(mine))).toEqual(['apples']);
			expect(names(items(theirs))).toEqual(['apples', 'bananas']);
			expect(await store.readData('.shopping-list')).toBe('apples\nbananas\n');
			await store.flush();
			expect(git(directoryOf(store), 'log', '-2', '--format=%an %s').trim().split('\n')).toEqual([
				'Bob Add bananas to the shopping list',
				'Alice Add apples to the shopping list'
			]);
		}
	});

	it('refuses recipes, week menus and list entries that do not exist, and keeps the list as it was', async () => {
		const store = await setup({ '.shopping-list': 'milk\n' });
		await expect(addRecipes(store, alice, [{ path: 'Nope', quantity: null }])).rejects.toMatchObject({
			status: 404,
			message: 'Nope does not exist'
		});
		await expect(addRecipes(store, alice, [{ path: 'Plans/Nope.menu', quantity: null }])).rejects.toMatchObject({
			status: 404,
			message: 'Plans/Nope.menu does not exist'
		});
		expect(await store.readData('.shopping-list')).toBe('milk\n');
		{
			const store = await setup({ '.shopping-list': 'milk\n' });
			await expect(
				addRecipes(store, alice, [
					{ path: 'Soup', quantity: null },
					{ path: 'Nope', quantity: null }
				])
			).rejects.toMatchObject({ status: 404 });
			expect(await store.readData('.shopping-list')).toBe('milk\n');
			expect(store.syncStatus().pendingChanges).toBe(0);
		}
	});

	it.each([
		['an entry before it is gone', './Soup\nmilk\neggs\n', 'milk\neggs\n'],
		['its amount changed', './Soup{2}\nmilk\n', './Soup{4}\nmilk\n'],
		['a recipe inside it changed', './Soup\n  ./Pasta\n', './Soup\n  ./Pasta{2}\n'],
		['one of two equal entries is gone', './Soup\n./Soup\n', './Soup\n']
	])('refuses a change of a list entry from an old view when %s', async (_case, before, after) => {
		const store = await setup({ '.shopping-list': before });
		const ref = await referenceAt(store, 0);
		await store.update(bob, (tx) => tx.write('.shopping-list', after, 'Change'));
		const gone = { status: 404, message: 'That item is no longer on the list' };
		await expect(setQuantity(store, alice, ref, count(3))).rejects.toMatchObject(gone);
		await expect(removeEntry(store, alice, ref)).rejects.toMatchObject(gone);
		expect(await store.readData('.shopping-list')).toBe(after);
	});

	it('makes no commit for an empty addition', async () => {
		const store = await setup();
		const noItems = await addLooseItems(store, alice, ['', ' ']);
		const noRecipes = await addRecipes(store, alice, []);
		expect([noItems.entries, noRecipes.entries]).toEqual([[], []]);
		expect(store.syncStatus().pendingChanges).toBe(0);
	});

	it('starts empty, and marks missing recipes and week menus and broken files', async () => {
		const store = await setup({ '.shopping-list': './Gone\n./Plans/Gone.menu\n./../x.menu\n', 'config/pantry.conf': 'not toml [' });
		const view = await shoppingView(store);
		expect(view.entries.map((e) => [e.kind, e.label, e.found])).toEqual([
			['recipe', 'Gone', false],
			['menu', 'Gone', false],
			['menu', 'x', false]
		]);
		expect(view.missing).toEqual(['Gone', 'Plans/Gone.menu', '../x.menu']);
		expect(view.warnings).toEqual(['config/pantry.conf could not be read, so pantry stock is not shown']);
		{
			const store = await setup();
			expect(await shoppingView(store)).toEqual({ entries: [], aisles: [], atHome: [], inBasket: [], missing: [], warnings: [] });
		}
	});

	it('shows the dishes of a week menu with wrong front matter, and warns once', async () => {
		const menu = '---\nservings: 4\nnotes: "\n---\n== Monday ==\nDinner: @./Pasta{4%servings}\n';
		const store = await setup({ 'Plans/2026-W49.menu': menu, '.shopping-list': './Plans/2026-W49.menu\n./Plans/2026-W49.menu\n' });
		const view = await shoppingView(store);
		expect(amounts(view, 'spaghetti')).toEqual([grams(800)]);
		expect(view.entries.map((e) => [e.found, e.readable])).toEqual([
			[true, true],
			[true, true]
		]);
		expect(view.warnings).toEqual([
			expect.stringMatching(
				/^The front matter of Plans\/2026-W49\.menu cannot be read, so the amounts of its dishes can be wrong: .* at line \d+, column \d+$/v
			)
		]);
	});

	it('shows the list with a warning for each other file that it cannot read, and lets the user check off an item', async () => {
		// A folder with the name of the file.
		const settings = { 'config/aisle.conf/note': 'x', 'config/pantry.conf/note': 'x', 'config/sous.toml/note': 'x' };
		const warnings = [
			'config/aisle.conf could not be read, so the items are not in their aisles',
			'config/pantry.conf could not be read, so pantry stock is not shown',
			'All household settings are off: config/sous.toml cannot be read: EISDIR: illegal operation on a directory, read'
		];
		const store = await bare({ '.shopping-list': 'milk\n', '.shopping-checked/note': 'x', '.shopping-in-basket/note': 'x', ...settings });
		const view = await shoppingView(store);
		expect(view.aisles.map(({ name, items }) => [name, items.map((item) => item.name)])).toEqual([['Other', ['milk']]]);
		expect(view.warnings).toEqual([
			'.shopping-checked could not be read, so no item shows as checked off',
			'.shopping-in-basket could not be read, so no item shows as in basket',
			...warnings
		]);
		await expect(check(store, alice, 'milk')).rejects.toThrow('.shopping-checked cannot be read');
		const other = await bare({ '.shopping-list': 'milk\n', ...settings });
		const checked = await check(other, alice, 'milk');
		expect(checked.aisles.at(0)?.items.at(0)?.checked).toBe(true);
		expect(checked.warnings).toEqual(warnings);
	});

	it('gives an error for a shopping list that it cannot read, and does not write over it', async () => {
		const store = await bare({ '.shopping-list/note': 'x' });
		const error = { status: 500, message: '.shopping-list cannot be read: EISDIR: illegal operation on a directory, read' };
		await expect(shoppingView(store)).rejects.toMatchObject(error);
		await expect(clear(store, alice)).rejects.toMatchObject(error);
	});

	it('marks a week menu that it cannot read, and shows the rest of the list', async () => {
		// Sous finds a folder with the name of the week menu, and it cannot read that. The recipe also looks for its date there.
		const file = 'Plans/2026-W50.menu';
		const store = await setup({ [`${file}/note.txt`]: 'a folder', '.shopping-list': `./${file}\n./Soup\n./Plans/Gone.menu\n` });
		const view = await shoppingView(store, TODAY);
		expect(view.entries.map((e) => [e.label, e.found, e.readable])).toEqual([
			['2026-W50', true, false],
			['Soup', true, true],
			['Gone', false, true]
		]);
		expect(view.missing).toEqual(['Plans/Gone.menu']);
		expect(view.warnings).toEqual([
			expect.stringMatching(/^The dishes of a week menu are not on this list: Plans\/2026-W50\.menu cannot be read: EISDIR/v)
		]);
		expect(amounts(view, 'carrots')).toEqual([count(4)]);
	});

	it('changes the amount of a list entry and removes list entries', async () => {
		const store = await setup({ '.shopping-list': './Soup\n./Plans/2026-W49.menu\nmilk\n' });
		const view = await setQuantity(store, alice, await referenceAt(store, 0), count(3));
		expect(amounts(view, 'carrots')).toEqual([count(12)]);
		expect(view.updatedRef).toBe(view.entries[0]?.ref);
		await removeEntry(store, alice, await referenceAt(store, 2));
		const left = await removeEntry(store, alice, await referenceAt(store, 1));
		expect(left.entries.map((e) => e.label)).toEqual(['Soup']);
		expect(await store.readData('.shopping-list')).toBe('./Soup{3}\n');
		await store.flush();
		expect(lastCommit(store)).toBe('Update shopping list; Remove milk from the shopping list; Remove 2026-W49 from the shopping list');
	});

	it('drops only the final .menu from the name of a week menu', async () => {
		const store = await setup({ 'Plans/x.menu-2.menu': '== Monday (2026-11-30) ==\n@bread{1}\n', '.shopping-list': './Plans/Gone.menu\n' });
		const view = await addRecipes(store, alice, [{ path: 'Plans/x.menu-2.menu', quantity: null }]);
		expect(await store.readData('.shopping-list')).toBe('./Plans/Gone.menu\n./Plans/x.menu-2.menu\n');
		expect(view.entries.map((e) => [e.label, e.found])).toEqual([
			['Gone', false],
			['x.menu-2', true]
		]);
		expect(item(view, 'bread')?.sources).toEqual(['Plans/x.menu-2']);
		await store.flush();
		expect(lastCommit(store)).toBe('Add x.menu-2 to the shopping list');
		await removeEntry(store, alice, await referenceAt(store, 1));
		await store.flush();
		expect(lastCommit(store)).toBe('Remove x.menu-2 from the shopping list');
	});

	it('removes the loose items of a shopping item under every synonym and keeps its recipe part, also for a synonym the user typed', async () => {
		const store = await setup({ '.shopping-list': './Pasta\ncourgette{2}\nmilk\nZucchini\n' });
		const view = await removeLooseItem(store, alice, 'zucchini');
		expect(item(view, 'zucchini')).toMatchObject({ quantities: [count(1)], sources: ['Pasta'], loose: false });
		expect(await store.readData('.shopping-list')).toBe('./Pasta\nmilk\n');
		await store.flush();
		expect(lastCommit(store)).toBe('Remove courgette, Zucchini from the shopping list');
		await removeLooseItem(store, alice, 'milk');
		expect(await store.readData('.shopping-list')).toBe('./Pasta\n');
		{
			const store = await setup({
				'config/aisle.conf': '[Dairy]\nMilk|whole milk\n',
				'.shopping-list': 'Whole  Milk{1%l}\nbutter\n'
			});
			const before = await shoppingView(store);
			expect(names(items(before))).toEqual(['Milk', 'butter']);
			const view = await removeLooseItem(store, alice, 'milk');
			expect(names(items(view))).toEqual(['butter']);
			expect(await store.readData('.shopping-list')).toBe('butter\n');
		}
	});

	it('refuses to remove the loose items of a shopping item that has none left or that is gone', async () => {
		const store = await setup({ '.shopping-list': './Pasta\nmilk\n' });
		await expect(removeLooseItem(store, alice, 'zucchini')).rejects.toMatchObject({
			message: 'Nothing added by hand is left for zucchini',
			status: 409
		});
		expect(await store.readData('.shopping-list')).toBe('./Pasta\nmilk\n');
		{
			const store = await setup({ '.shopping-list': './Pasta\nmilk\n' });
			for (const key of ['eggs', 'Milk', ' milk', '']) {
				await expect(removeLooseItem(store, alice, key)).rejects.toMatchObject({
					message: 'That item is no longer on the list',
					status: 404
				});
			}
			expect(await store.readData('.shopping-list')).toBe('./Pasta\nmilk\n');
		}
	});
});

describe('check-offs', () => {
	it('checks off, unchecks, removes, moves and clears shopping items under any of their names', async () => {
		const store = await setup({ '.shopping-list': './Soup\nmilk\nbutter\n' });
		await check(store, alice, 'carrots');
		await check(store, alice, 'milk');
		let view = await uncheck(store, alice, 'carrots');
		expect(await store.readData('.shopping-checked')).toBe('+ carrots\n+ milk\n- carrots\n');
		expect(item(view, 'milk')?.checked).toBe(true);
		expect(item(view, 'carrots')?.checked).toBe(false);

		await check(store, alice, 'water');
		await store.update(alice, (tx) => tx.append('.shopping-checked', '+ gone\n', 'Check off shopping'));
		view = await removeChecked(store, alice);
		expect(await store.readData('.shopping-list')).toBe('./Soup\nbutter\n');
		expect(await store.readData('.shopping-checked')).toBe('+ water\n');
		expect(item(view, 'water')?.checked).toBe(true);

		view = await clear(store, alice);
		expect(view).toEqual({ entries: [], aisles: [], atHome: [], inBasket: [], missing: [], warnings: [] });
		expect(await store.readData('.shopping-list')).toBe('');
		expect(await store.readData('.shopping-checked')).toBe('');
		expect(lastCommit(store)).toBe('Clear the shopping list');
		{
			const store = await setup({ '.shopping-list': './Pasta\n  Whole  Milk {1%l}\n' });
			await check(store, alice, 'zucchini');
			const view = await check(store, alice, 'whole milk');
			expect(await store.readData('.shopping-checked')).toBe('+ zucchini\n+ Whole  Milk\n');
			expect(item(view, 'zucchini')?.checked).toBe(true);
			expect(item(view, 'Whole  Milk')?.checked).toBe(true);
		}
		{
			const store = await setup({ '.shopping-list': 'milk\n' });
			await check(store, alice, 'milk');
			await store.flush();
			expect(lastCommit(store)).toBe('Check off shopping');
			await uncheck(store, alice, 'milk');
			await store.flush();
			expect(lastCommit(store)).toBe('Uncheck shopping');
		}
		{
			const store = await setup({ '.shopping-list': './Pasta\n' });
			await check(store, alice, 'zucchini');
			await removeChecked(store, alice);
			expect(await store.readData('.shopping-checked')).toBe('+ zucchini\n');
		}
		{
			const store = await setup({ '.shopping-list': './Pasta\n' });
			for (const change of [check, uncheck]) {
				for (const key of ['milk', 'courgette', 'Zucchini']) {
					await expect(change(store, alice, key)).rejects.toMatchObject({ message: 'That item is no longer on the list', status: 404 });
				}
			}
			expect(await store.readData('.shopping-checked')).toBe('');
			expect(store.syncStatus().pendingChanges).toBe(0);
		}
		{
			const store = await setup({
				'config/aisle.conf': '[produce]\nzucchini|courgette\n\n[Dairy]\nMilk|whole milk|skim milk\n',
				'.shopping-list': './Pasta\nwhole milk\nskim milk{1%l}\nZucchini\nbutter\nflour\n',
				'.shopping-checked': '+ skim milk\n+ courgette\n+ butter\n+ flour\n- flour\n'
			});
			const view = await removeChecked(store, alice);
			expect(await store.readData('.shopping-list')).toBe('./Pasta\nflour\n');
			expect(await store.readData('.shopping-checked')).toBe('+ courgette\n');
			expect(item(view, 'zucchini')?.checked).toBe(true);
			expect(lastCommit(store)).toBe('Remove checked items from the shopping list');
		}
		{
			const store = await setup({
				'config/aisle.conf': '[Dairy]\nMilk|whole milk\n',
				'.shopping-list': 'whole milk{1%l}\n',
				'.shopping-checked': '+ milk\n'
			});
			expect(item(await shoppingView(store), 'Milk')?.checked).toBe(true);
			const view = await removeChecked(store, alice);
			expect(await store.readData('.shopping-list')).toBe('');
			expect(item(view, 'Milk')).toBeUndefined();
			expect(await store.readData('.shopping-checked')).toBe('');
		}
		{
			const store = await setup({ '.shopping-list': './Soup\n' });
			const view = await moveToAisle(store, bob, 'carrots', 'roots');
			expect(view.aisles.map((aisle) => [aisle.name, names(aisle.items)])).toEqual([
				['pantry', ['salt']],
				['roots', ['carrots']],
				['Other', ['water']]
			]);
			expect(await store.readData('config/aisle.conf')).toBe('[produce]\nzucchini|courgette\n\n[pantry]\nsalt\n\n[roots]\ncarrots\n');
			await store.flush();
			expect(git(directoryOf(store), 'log', '-1', '--format=%an %s').trim()).toBe('Bob Put carrots in roots');
		}
		{
			const store = await setup({ '.shopping-list': './Pasta\nOat Milk\n' });
			await moveToAisle(store, alice, 'zucchini', ' Pantry ');
			const view = await moveToAisle(store, alice, 'oat milk', 'dairy');
			expect(await store.readData('config/aisle.conf')).toBe(
				'[produce]\ncarrots\n\n[pantry]\nsalt\nzucchini|courgette\n\n[dairy]\nOat Milk\n'
			);
			expect(view.aisles.map((aisle) => [aisle.name, names(aisle.items)])).toEqual([
				['pantry', ['zucchini']],
				['dairy', ['Oat Milk']],
				['Other', ['spaghetti']]
			]);
		}
		{
			const store = await setup({ '.shopping-list': 'milk\n' });
			const before = await store.readData('config/aisle.conf');
			await expect(moveToAisle(store, alice, 'bread', 'bakery')).rejects.toMatchObject({
				message: 'That item is no longer on the list',
				status: 404
			});
			await expect(moveToAisle(store, alice, 'milk', ' ')).rejects.toMatchObject({ message: 'Pick an aisle', status: 400 });
			await expect(moveToAisle(store, alice, 'milk', 'a[b')).rejects.toMatchObject({ status: 400 });
			expect(await store.readData('config/aisle.conf')).toBe(before);
		}
	});

	it('matches a check-off under any merged name, and unchecks it under every name, also a check-off of another user', async () => {
		const store = await setup({ '.shopping-list': './Pasta\nCourgette\n' });
		await store.update(bob, (tx) => tx.append('.shopping-checked', '+ courgette\n', 'Check off shopping'));
		expect(item(await shoppingView(store), 'zucchini')?.checked).toBe(true);
		const view = await uncheck(store, alice, 'zucchini');
		expect(item(view, 'zucchini')?.checked).toBe(false);
		expect(await store.readData('.shopping-checked')).toBe('+ courgette\n- zucchini\n- courgette\n');
		{
			const view = await viewOf({
				'config/aisle.conf': '[produce]\ntomatoes|tomato\ngarlic\n',
				'.shopping-list': 'Tomato{200%g}\ngarlic\nGarlic\n',
				'.shopping-checked': '+ tomato\n+ garlic\n- tomatoes\n'
			});
			expect(view.aisles.at(0)?.items).toMatchObject([
				{ name: 'tomatoes', checked: true },
				{ name: 'garlic', checked: true }
			]);
			expect(view.aisles.at(0)?.items.at(0)).not.toHaveProperty('names');
		}
	});
});

describe('amounts', () => {
	it('gives the servings of each recipe on the list, or how many times to make a recipe without recipe servings', async () => {
		const view = await viewOf({
			'Stock.cook': '---\nyield: 1 l\nservings: 4\n---\nBoil @bones{1%kg}.\n',
			'.shopping-list':
				'./Pasta\n./Stock{2%l}\n./Pasta{2%l}\n./sauces/Tomato Sauce{2}\n./sauces/Tomato Sauce{3%servings}\n./sauces/Tomato Sauce{some}\n./Gone{2}\n'
		});
		expect(view.entries.map((entry) => entry.amount)).toEqual([
			{ countOf: 'servings', count: 2, text: '2 servings' },
			{ countOf: 'servings', count: 8, text: '2 l' },
			{ countOf: 'servings', count: null, text: '2 l' },
			{ countOf: 'times', count: 2, text: '× 2' },
			{ countOf: 'times', count: 3, text: '3 servings' },
			{ countOf: 'times', count: null, text: 'some' },
			null
		]);
	});

	it('expands recipes and sub-recipes without optional and hidden ingredients, and scales a recipe by a number, servings or a text amount', async () => {
		const view = await viewOf({ '.shopping-list': './Pasta{2}\nolive oil{1%l}\n' });
		expect(view.aisles.map((aisle) => aisle.name)).toEqual(['Other']);
		expect(items(view).map((each) => [each.name, each.quantities, each.sources])).toEqual([
			['garlic', [{ value: { kind: 'number', value: 4 }, unit: 'cloves', scalable: true }], ['Tomato Sauce']],
			['olive oil', [{ value: { kind: 'number', value: 1 }, unit: 'l', scalable: true }], []],
			['salt', [{ value: { kind: 'number', value: 1 }, unit: 'tsp', scalable: false }], ['Pasta']],
			['spaghetti', [grams(400)], ['Pasta']],
			['tomatoes', [grams(800)], ['Tomato Sauce']]
		]);
		expect(view.missing).toEqual([]);
		expect(view.warnings).toEqual([]);
		{
			const cases: [string, number][] = [
				['3', 600],
				['3% ', 600],
				['2-3', 400],
				['6%servings', 600],
				['1%serving', 100],
				['a lot', 200]
			];
			for (const [amount, spaghetti] of cases) {
				const view = await viewOf({ '.shopping-list': `./Pasta{${amount}}\n` });
				expect(amounts(view, 'spaghetti'), amount).toEqual([grams(spaghetti)]);
				expect(view.warnings).toEqual([]);
			}
		}
	});

	it('adds accepted optional ingredients and optional recipes, and names loose items and selections after their source', async () => {
		const view = await viewOf({ '.shopping-list': './Pasta\n  ? parmesan{50%g}\n  ? ./Salad{1}\n  ./Salad{1}\n' });
		const optional = items(view).filter((each) => each.optionalQuantities.length > 0 || each.optionalOnly);
		expect(optional.map((each) => [each.name, each.optionalQuantities, each.optionalOnly, each.sources])).toEqual([
			['garlic', [{ value: { kind: 'number', value: 1 }, unit: 'clove', scalable: true }], false, ['Tomato Sauce', 'Salad']],
			['lettuce', [count(1)], true, ['Salad']],
			['parmesan', [grams(50)], true, ['Pasta']]
		]);
		{
			const view = await viewOf({
				'Plans/Next.menu': '== Monday ==\n@bread{1}\n@./Gone{}\n',
				'Old.menu/Week.menu': '== Monday ==\n@jam{1}\n',
				'.shopping-list': './Plans/Next.menu\n./Mains/Pasta\n  ? basil\n./Old.menu/Week.menu\n'
			});
			expect(items(view).map((each) => [each.name, each.sources])).toEqual([
				['basil', ['Pasta']],
				['bread', ['Plans/Next']],
				['jam', ['Old.menu/Week']]
			]);
			expect(view.missing).toEqual(['Gone', 'Mains/Pasta']);
		}
	});

	it('expands week menus with their default servings, and counts a recipe without servings as one serving', async () => {
		const view = await viewOf({ '.shopping-list': './Plans/Week.menu\n' });
		expect(amounts(view, 'spaghetti')).toEqual([grams(400)]);
		expect(item(view, 'bread')).toMatchObject({ quantities: [count(1)], sources: ['Plans/Week'], optionalOnly: false });
		expect(amounts(view, 'lettuce')).toEqual([count(2)]);
		expect(amounts(view, 'tomatoes')).toEqual([grams(800)]);
		{
			const view = await viewOf({
				'Plans/Sauce.menu': '---\nservings: 3\n---\n== Monday ==\n@./sauces/Tomato Sauce{}\n',
				'.shopping-list': './Plans/Sauce.menu\n./sauces/Tomato Sauce{2%Servings}\n'
			});
			expect(amounts(view, 'tomatoes')).toEqual([{ value: { kind: 'number', value: 2 }, unit: 'kg', scalable: true }]);
		}
	});

	it('multiplies a whole week menu by a plain number, also by its amount on the list', async () => {
		const view = await viewOf({ '.shopping-list': './Plans/Week.menu{2}\n' });
		expect(amounts(view, 'spaghetti')).toEqual([grams(800)]);
		expect(amounts(view, 'bread')).toEqual([count(2)]);
		expect(amounts(view, 'lettuce')).toEqual([count(4)]);
		expect(amounts(view, 'tomatoes')).toEqual([{ value: { kind: 'number', value: 1.6 }, unit: 'kg', scalable: true }]);
		expect(view.warnings).toEqual([]);
		{
			const store = await setup({ '.shopping-list': './Plans/2026-W49.menu{2}\n' });
			const view = await shoppingView(store);
			expect(view.entries[0]).toMatchObject({ kind: 'menu', quantity: count(2) });
			expect(amounts(view, 'spaghetti')).toEqual([grams(800)]);
			expect(amounts(view, 'bread')).toEqual([count(2)]);
		}
	});

	it('sets the default servings of a week menu with %servings', async () => {
		const view = await viewOf({ '.shopping-list': './Plans/Week.menu{6%servings}\n' });
		expect(amounts(view, 'spaghetti')).toEqual([grams(600)]);
		expect(amounts(view, 'bread')).toEqual([count(1)]);
		expect(amounts(view, 'lettuce')).toEqual([count(2)]);
	});

	it('warns about a week menu amount in another unit and keeps the week menu as planned', async () => {
		const view = await viewOf({ '.shopping-list': './Plans/Week.menu{2%kg}\n' });
		expect(amounts(view, 'spaghetti')).toEqual([grams(400)]);
		expect(view.warnings).toEqual(["Can't scale Plans/Week by kg, only by a number or servings"]);
	});

	it('keeps a week menu as planned for a text amount or servings that are not a number', async () => {
		const view = await viewOf({
			'Plans/Odd.menu': '---\nservings: lots\n---\n== Monday ==\n@./Pasta{}\n',
			'.shopping-list': './Plans/Odd.menu{some}\n'
		});
		expect(amounts(view, 'spaghetti')).toEqual([grams(200)]);
	});

	it('scales a recipe by its yield in the same unit, and warns and keeps the amounts without such a yield', async () => {
		const cases: [string, unknown[], string[]][] = [
			['yield: 1 kg', [grams(200)], []],
			['yield:\n  - 2 jars\n  - 1%kg', [grams(200)], []],
			['yield: 0 kg', [grams(400)], ['No yield in g to scale a recipe by']],
			['yield: ""', [grams(400)], ['No yield in g to scale a recipe by']]
		];
		for (const [recipeYield, tomatoes, warnings] of cases) {
			const sauce = `---\n${recipeYield}\n---\nSimmer @tomatoes{400%g}.\n`;
			const view = await viewOf({ 'sauces/Tomato Sauce.cook': sauce, '.shopping-list': './sauces/Tomato Sauce{500%g}\n' });
			expect(amounts(view, 'tomatoes'), recipeYield).toEqual(tomatoes);
			expect(view.warnings).toEqual(warnings);
		}
		{
			const view = await viewOf({
				'Dough.cook': '---\nyield: 500 g\n---\nKnead @flour{300%g}.\n',
				'Pizza.cook': 'Top @./Dough{500%g} with @cheese{100%g}.\n',
				'.shopping-list': './Pizza{2}\n'
			});
			expect(amounts(view, 'flour')).toEqual([grams(600)]);
			expect(view.warnings).toEqual([]);
		}
		{
			const cases = [
				['sauces/Tomato Sauce', '250%ml', 'No yield in ml to scale a recipe by'],
				['Pasta', '2%cups', 'No yield in cups to scale Pasta by']
			] as const;
			for (const [path, amount, warning] of cases) {
				const view = await viewOf({ '.shopping-list': `./${path}{${amount}}\n` });
				expect(view.warnings).toEqual([warning]);
				expect(amounts(view, 'tomatoes')).toEqual([grams(400)]);
			}
		}
	});

	it('follows references up to eight recipes deep, and reports missing recipes and recipes that refer back to themselves', async () => {
		for (const list of ['./R0\n', './Plans/Chain.menu\n']) {
			const chain: Record<string, string> = { 'Plans/Chain.menu': '== Monday ==\n@./R0{}\n', '.shopping-list': list };
			for (let n = 0; n < 10; n++) {
				chain[`R${String(n)}.cook`] =
					`---\ntitle: R${String(n)}\nservings: 1\n---\nUse @food ${String(n)}{1} and @./R${String(n + 1)}{1}.\n`;
			}
			const view = await viewOf(chain);
			expect(names(items(view)), list).toEqual(['food 0', 'food 1', 'food 2', 'food 3', 'food 4', 'food 5', 'food 6', 'food 7']);
			expect(view.warnings).toEqual(['Skipped R8: it refers back to itself']);
		}
		{
			const view = await viewOf({ '.shopping-list': './Nope\n./Loop\n' });
			expect(view.missing).toEqual(['Nope']);
			expect(view.warnings).toEqual(['Skipped Loop: it refers back to itself']);
		}
	});
});

const sumText = (quantities: Quantity[]) => {
	return addQuantities(quantities)
		.map((quantity) => quantityText(quantity))
		.toSorted((a, b) => a.localeCompare(b));
};
const useText = ({ date, quantities, optionalQuantities, atHome, optionalAtHome, covered, sources, loose, optionalOnly }: ShoppingUse) => {
	return [
		date ?? 'no date',
		...quantities.map((quantity) => quantityText(quantity)),
		...optionalQuantities.map((quantity) => `${quantityText(quantity)} optional`),
		...atHome.map((quantity) => `${quantityText(quantity)} at home`),
		...optionalAtHome.map((quantity) => `${quantityText(quantity)} optional at home`),
		...(covered ? ['covered'] : []),
		...(optionalOnly ? ['only optional'] : []),
		...sources.map((source) => `for ${source}`),
		...(loose ? ['by hand'] : [])
	].join(', ');
};

const subtract = { 'config/sous.toml': 'pantry_subtraction = "subtract"\n' };
const creamRecipe = (title: string, amount: string) => `---\ntitle: ${title}\n---\n@cream{${amount}}\n`;
// Cream for Monday, Saturday and Sunday of W50, and for a recipe without a date.
const cream = (quantity: string) => {
	return {
		...subtract,
		'config/pantry.conf': `[pantry]\ncream = "${quantity}"\n`,
		'Soup.cook': creamRecipe('Soup', '100%ml'),
		'Gratin.cook': creamRecipe('Gratin', '200%ml'),
		'Pie.cook': creamRecipe('Pie', '300%ml'),
		'Stew.cook': creamRecipe('Stew', '400%ml'),
		'Plans/2026-W50.menu': '== Monday ==\n@./Soup{}\n\n== Saturday ==\n@./Gratin{}\n\n== Sunday ==\n@./Pie{}\n',
		'.shopping-list': './Plans/2026-W50.menu\n./Stew\n'
	};
};

describe('uses', () => {
	// 12 December 2026 is the Saturday of W50.
	it('gives each date on which a shopping item is needed, with the amounts and the recipes of that date', async () => {
		const cases: { rule: string; files: Record<string, string>; today?: string; uses: Record<string, string[]> }[] = [
			{
				rule: 'a planned dish has its date, also on two days, without a date in the file, and in a recipe inside a recipe',
				files: {
					'Salad.cook': '---\ntitle: Salad\n---\nToss @Garlic{1%cloves}.\n',
					'Plans/2026-W50.menu':
						'== Friday (2026-12-11) ==\n@./Pasta{1%servings}\n\n== wednesday ==\nDinner: @./Pasta{}, @./Salad{}, @bread{1}\n',
					'.shopping-list': './Plans/2026-W50.menu\n'
				},
				uses: {
					spaghetti: ['2026-12-09, 200 g, for Pasta', '2026-12-11, 100 g, for Pasta'],
					garlic: ['2026-12-09, 3 cloves, for Tomato Sauce, for Salad', '2026-12-11, 1 cloves, for Tomato Sauce'],
					bread: ['2026-12-09, 1, for Plans/2026-W50']
				}
			},
			{
				rule: 'a recipe on its own has the last date in this week and the next week, by its path and not by its title',
				files: {
					'Mains/Gratin.cook': '---\ntitle: Potato Gratin\n---\n@cream{1%l}\n',
					'Sides/Gratin.cook': '---\ntitle: Potato Gratin\n---\n@leek{1}\n',
					'Plans/2026-W50.menu': '== Monday ==\n@./Pasta{}, @./Sides/Gratin{}\n',
					'Plans/2026-W51.menu': '== Thursday ==\n@./Pasta{}\n\n== Tuesday ==\n@./Pasta{}, @./Mains/Gratin{}\n',
					'Plans/2026-W52.menu': '== Monday ==\n@./Pasta{}, @./Salad{}\n',
					'.shopping-list': './Pasta\n./Sides/Gratin\n./Mains/Gratin\n./Salad\n'
				},
				uses: {
					spaghetti: ['2026-12-17, 200 g, for Pasta'],
					tomatoes: ['2026-12-17, 400 g, for Tomato Sauce'],
					leek: ['2026-12-07, 1, for Potato Gratin'],
					cream: ['2026-12-15, 1 l, for Potato Gratin'],
					lettuce: ['no date, 1, for Salad']
				}
			},
			{
				rule: 'a loose item has no date, and the use without a date is the last one',
				files: {
					'Plans/2026-W51.menu': '== Monday ==\n@./Pasta{}\n',
					'.shopping-list': 'spaghetti{1%kg}\n./Salad\nLettuce\n./Pasta\n'
				},
				uses: {
					spaghetti: ['2026-12-14, 200 g, for Pasta', 'no date, 1 kg, by hand'],
					lettuce: ['no date, 1, for Salad, by hand']
				}
			},
			{
				rule: 'an accepted option has the date of the recipe that it belongs to, and stays optional',
				files: {
					'Plans/2026-W50.menu': '== Monday ==\n@./Pasta{}\n\n== Sunday ==\n@./Salad{}\n',
					'.shopping-list': './Pasta\n  ? parmesan{50%g}\n  ? basil\n  ? ./Salad{1}\n./Plans/2026-W50.menu\n  ? jam\n  ? ./Salad{1}\n'
				},
				uses: {
					parmesan: ['2026-12-07, 50 g optional, only optional, for Pasta'],
					basil: ['2026-12-07, only optional, for Pasta'],
					lettuce: [
						'2026-12-07, 1 optional, only optional, for Salad',
						'2026-12-13, 1, for Salad',
						'no date, 1 optional, only optional, for Salad'
					],
					garlic: [
						'2026-12-07, 4 cloves, 1 clove optional, for Tomato Sauce, for Salad',
						'2026-12-13, 1 clove, for Salad',
						'no date, 1 clove optional, only optional, for Salad'
					],
					jam: ['no date, only optional, for 2026-W50.menu']
				}
			},
			{
				rule: 'the last week of a year has days in the next year',
				today: '2026-12-26',
				files: {
					'Plans/2026-W53.menu': '== Friday ==\n@./Pasta{}, @bread{1}\n',
					'.shopping-list': './Plans/2026-W53.menu\n./Pasta\n'
				},
				uses: { spaghetti: ['2027-01-01, 400 g, for Pasta'], bread: ['2027-01-01, 1, for Plans/2026-W53'] }
			},
			{
				rule: 'a day without a real date has no date, and a recipe on its own ignores a date outside the week of the file',
				files: {
					'Plans/Party.menu': '== Monday ==\n@jam{1}\n\n== Eve (2026-12-31) ==\n@bread{1}\n',
					'Plans/2026-W50.menu': '== Monday (2026-02-31) ==\n@butter{1}\n\n== May (2027-05-03) ==\n@./Salad{}\n',
					'.shopping-list': './Plans/Party.menu\n./Plans/2026-W50.menu\n./Salad\n'
				},
				uses: {
					jam: ['no date, 1, for Plans/Party'],
					bread: ['2026-12-31, 1, for Plans/Party'],
					butter: ['no date, 1, for Plans/2026-W50'],
					lettuce: ['2027-05-03, 1, for Salad', 'no date, 1, for Salad']
				}
			},
			{
				rule: 'in the mode show, the pantry does not reduce the uses',
				files: { ...cream('150%ml'), 'config/sous.toml': 'pantry_subtraction = "show"\n' },
				uses: {
					cream: [
						'2026-12-07, 100 ml, for Soup',
						'2026-12-12, 200 ml, for Gratin',
						'2026-12-13, 300 ml, for Pie',
						'no date, 400 ml, for Stew'
					]
				}
			},
			{
				rule: 'a pantry quantity that covers the first day from today',
				files: cream('200%ml'),
				uses: {
					cream: [
						'2026-12-07, 100 ml, for Soup',
						'2026-12-12, 200 ml at home, covered, for Gratin',
						'2026-12-13, 300 ml, for Pie',
						'no date, 400 ml, for Stew'
					]
				}
			},
			{
				rule: 'a pantry quantity that covers the first day and a part of the second day',
				files: cream('0.25%l'),
				uses: {
					cream: [
						'2026-12-07, 100 ml, for Soup',
						'2026-12-12, 200 ml at home, covered, for Gratin',
						'2026-12-13, 250 ml, 50 ml at home, for Pie',
						'no date, 400 ml, for Stew'
					]
				}
			},
			{
				rule: 'the use without a date comes after the days from today, and a past day comes last',
				files: cream('950%ml'),
				uses: {
					cream: [
						'2026-12-07, 50 ml, 50 ml at home, for Soup',
						'2026-12-12, 200 ml at home, covered, for Gratin',
						'2026-12-13, 300 ml at home, covered, for Pie',
						'no date, 400 ml at home, covered, for Stew'
					]
				}
			},
			{
				rule: 'the pantry quantity has a different unit',
				files: cream('2%pots'),
				uses: {
					cream: [
						'2026-12-07, 100 ml, for Soup',
						'2026-12-12, 200 ml, for Gratin',
						'2026-12-13, 300 ml, for Pie',
						'no date, 400 ml, for Stew'
					]
				}
			},
			{
				rule: 'the pantry covers the required amounts of each day before an optional amount, and it never covers a loose item',
				files: {
					...subtract,
					'config/pantry.conf': '[pantry]\nbutter = "330%g"\nsalt = {}\n',
					'Bread.cook': '---\ntitle: Bread\n---\n@butter{100%g} @salt\n',
					'Plans/2026-W50.menu': '== Saturday ==\n@./Bread{}\n\n== Sunday ==\n@./Bread{2}\n',
					'Roll.cook': '---\ntitle: Roll\n---\n@flour{1}\n',
					'Plans/2026-W51.menu': '== Monday ==\n@./Roll{}\n',
					'.shopping-list': './Plans/2026-W50.menu\n./Roll\n  ? butter{100%g}\n  ? salt\nbutter{50%g}\n'
				},
				uses: {
					butter: [
						'2026-12-12, 100 g at home, covered, for Bread',
						'2026-12-13, 200 g at home, covered, for Bread',
						'2026-12-14, 70 g optional, 30 g optional at home, only optional, for Roll',
						'no date, 50 g, by hand'
					],
					salt: ['2026-12-12, covered, for Bread', '2026-12-13, covered, for Bread', '2026-12-14, covered, only optional, for Roll']
				}
			},
			{
				rule: 'a use without an amount is at home only if the uses before it left something',
				today: '2026-12-11',
				files: {
					...subtract,
					'config/pantry.conf': '[pantry]\nbutter = "100%g"\nmint = "a bunch"\n',
					'Toast.cook': '---\ntitle: Toast\n---\n@butter @mint\n',
					'Cake.cook': '---\ntitle: Cake\n---\n@butter{400%g}\n',
					'Roll.cook': '---\ntitle: Roll\n---\n@flour{1}\n',
					'Plans/2026-W50.menu': '== Friday ==\n@./Roll{}\n\n== Saturday ==\n@./Toast{}\n\n== Sunday ==\n@./Cake{}\n',
					'Plans/2026-W51.menu': '== Monday ==\n@./Toast{}\n',
					'.shopping-list': './Plans/2026-W50.menu\n./Roll\n  ? butter\n./Plans/2026-W51.menu\n'
				},
				uses: {
					butter: [
						'2026-12-11, only optional, for Roll',
						'2026-12-12, covered, for Toast',
						'2026-12-13, 300 g, 100 g at home, for Cake',
						'2026-12-14, for Toast'
					],
					mint: ['2026-12-12, covered, for Toast', '2026-12-14, covered, for Toast']
				}
			},
			{
				rule: 'a range takes the pantry quantity from its low and its high amount',
				files: {
					...subtract,
					'config/pantry.conf': '[pantry]\ncarrots = "3"\n',
					'Mash.cook': '---\ntitle: Mash\n---\n@carrots{2-3}\n',
					'Plans/2026-W50.menu': '== Saturday ==\n@./Mash{}\n\n== Sunday ==\n@./Mash{2}\n',
					'.shopping-list': './Plans/2026-W50.menu\n'
				},
				uses: { carrots: ['2026-12-12, 2–3 at home, covered, for Mash', '2026-12-13, 3–6, 0–1 at home, for Mash'] }
			}
		];
		for (const { rule, files, today = '2026-12-12', uses } of cases) {
			const view = await viewOf(files, new Date(`${today}T00:00:00Z`));
			const all = [...items(view), ...view.atHome];
			const actual = Object.keys(uses).map((name) => [name, all.find((each) => each.name === name)?.uses.map((use) => useText(use))]);
			expect(Object.fromEntries(actual), rule).toEqual(uses);
			for (const each of all) {
				expect(sumText(each.uses.flatMap((use) => use.quantities)), `${rule}: ${each.name}`).toEqual(sumText(each.quantities));
				const optional = each.uses.flatMap((use) => use.optionalQuantities);
				expect(sumText(optional), `${rule}: ${each.name}, optional`).toEqual(sumText(each.optionalQuantities));
			}
		}
	});
});

describe('aisles', () => {
	const aisleFile = '[produce]\ntomatoes|tomato\ngarlic\n[dairy]\nmilk\n';

	it('groups shopping items by aisle, adds their amounts and lists each source once', async () => {
		const view = await viewOf({
			'config/aisle.conf': aisleFile,
			'A.cook': '---\ntitle: A\n---\n@garlic{2%cloves} @Tomato{200%g} @oil{3%el}\n',
			'B.cook': '---\ntitle: B\n---\n@tomatoes{0.5%kg} @oil{2%el}\n',
			'.shopping-list': './A\n./B\n  ? garlic{1%cloves}\n  ? basil\n'
		});
		expect(item(view, 'tomatoes')).toMatchObject({ quantities: [grams(700)], sources: ['A', 'B'], optionalOnly: false });
		expect(item(view, 'garlic')).toMatchObject({
			quantities: [{ value: { kind: 'number', value: 2 }, unit: 'cloves', scalable: true }],
			optionalQuantities: [{ value: { kind: 'number', value: 1 }, unit: 'cloves', scalable: true }],
			optionalOnly: false
		});
		expect(item(view, 'basil')).toMatchObject({ optionalOnly: true, quantities: [], optionalQuantities: [] });
		expect(amounts(view, 'oil')).toEqual([{ value: { kind: 'number', value: 5 }, unit: 'el', scalable: true }]);
		{
			const view = await viewOf({
				'config/aisle.conf': aisleFile,
				'.shopping-list': 'zucchini\nmilk\ngarlic\nbasil\nolive oil\nTomato\nsalt\n'
			});
			expect(view.aisles.map((aisle) => [aisle.name, names(aisle.items)])).toEqual([
				['produce', ['tomatoes', 'garlic']],
				['dairy', ['milk']],
				['Other', ['basil', 'olive oil', 'salt', 'zucchini']]
			]);
		}
		{
			const view = await viewOf({ 'config/aisle.conf': '[b]\nx\n[a]\ny\n', '.shopping-list': 'y\nx\n' });
			expect(view.aisles.map((aisle) => aisle.name)).toEqual(['b', 'a']);
		}
		{
			const view = await viewOf({
				'Pesto.cook': '---\ntitle: Pesto\n---\nCrush @basil{1}, then add @basil{1}.\n',
				'.shopping-list': './Pesto\n'
			});
			expect(items(view)).toMatchObject([{ name: 'basil', sources: ['Pesto'], loose: false }]);
		}
		{
			const view = await viewOf({
				'A.cook': '---\ntitle: A\n---\n@salt{=1%tsp} @eggs{=2} @sugar{=1%tsp}\n',
				'B.cook': '---\ntitle: B\n---\n@salt{=2%tsp} @eggs{=1} @sugar{1%tsp}\n',
				'.shopping-list': './A\n./B\n'
			});
			expect(items(view).map((each) => [each.name, each.quantities])).toEqual([
				['eggs', [{ value: { kind: 'number', value: 3 }, unit: null, scalable: false }]],
				['salt', [{ value: { kind: 'number', value: 3 }, unit: 'tsp', scalable: false }]],
				['sugar', [{ value: { kind: 'number', value: 2 }, unit: 'tsp', scalable: true }]]
			]);
		}
		{
			const view = await viewOf({ '.shopping-list': 'basil\n basil \n' });
			expect(items(view)).toMatchObject([{ name: 'basil', sources: [], loose: true }]);
		}
	});
});

describe('the pantry', () => {
	const files = {
		'.shopping-list': './Pasta\n./Soup\n',
		'config/pantry.conf': '[pantry]\nsalt = "1%kg"\nspaghetti = "500%g"\ncarrots = "1"\n'
	};

	it('adds a pantry note to each shopping item, and shows the list without pantry stock when the pantry file is broken', async () => {
		const store = await setup({ '.shopping-list': 'salt\n', 'config/pantry.conf': 'not toml [' });
		const view = await shoppingView(store);
		expect(item(view, 'salt')).toMatchObject({ pantry: null });
		expect(view.warnings).toEqual(['config/pantry.conf could not be read, so pantry stock is not shown']);
		{
			const view = await viewOf({
				'.shopping-list': 'basil\nolive oil\nsalt\n',
				'config/pantry.conf': '[pantry]\nsalt = "1%kg"\nolive_oil = { expire = "01.01.2030" }\n'
			});
			expect(items(view).map((each) => [each.name, each.pantry])).toEqual([
				['basil', null],
				['olive oil', 'in stock'],
				['salt', '1 kg']
			]);
		}
	});

	it('uses Show mode and warns when config/sous.toml has a wrong mode', async () => {
		const store = await setup({ ...files, 'config/sous.toml': 'pantry_subtraction = "hide"\n' });
		const view = await shoppingView(store);
		expect(view.atHome).toEqual([]);
		expect(item(view, 'spaghetti')).toMatchObject({ pantry: '500 g' });
		expect(view.warnings).toEqual([
			'config/sous.toml has a wrong value: pantry_subtraction is "hide", but it must be "show" or "subtract". Sous uses the default instead.'
		]);
	});

	it('subtracts the pantry from the list: Already at home, expiry dates, loose items and check-offs', async () => {
		const view = await viewOf({
			'config/sous.toml': 'pantry_subtraction = "subtract"\n',
			'config/aisle.conf': '[produce]\ntomatoes|tomato\nonions\n[dairy]\nmilk|whole milk\n[dry goods]\nrice\n',
			'config/pantry.conf': '[pantry]\nrice = "1000%g"\nmilk = "1%l"\ntomato = "100%g"\n',
			'Risotto.cook': '---\ntitle: Risotto\n---\n@rice{500%g} @whole milk{1%l} @onions{2} @Tomato{200%g}\n',
			'.shopping-list': './Risotto\n',
			'.shopping-checked': '+ rice\n'
		});
		expect(view.aisles.map((aisle) => [aisle.name, names(aisle.items)])).toEqual([['produce', ['tomatoes', 'onions']]]);
		expect(amounts(view, 'tomatoes')).toEqual([grams(100)]);
		expect(view.atHome).toEqual([
			{
				key: 'milk',
				name: 'milk',
				quantities: [],
				optionalQuantities: [],
				sources: ['Risotto'],
				loose: false,
				optionalOnly: false,
				checked: false,
				pantry: '1 l',
				inBasket: [],
				uses: [
					{
						date: null,
						quantities: [],
						optionalQuantities: [],
						atHome: [{ value: { kind: 'number', value: 1 }, unit: 'l', scalable: true }],
						optionalAtHome: [],
						covered: true,
						sources: ['Risotto'],
						loose: false,
						optionalOnly: false
					}
				]
			},
			{
				key: 'rice',
				name: 'rice',
				quantities: [],
				optionalQuantities: [],
				sources: ['Risotto'],
				loose: false,
				optionalOnly: false,
				checked: true,
				pantry: '1000 g',
				inBasket: [],
				uses: [
					{
						date: null,
						quantities: [],
						optionalQuantities: [],
						atHome: [{ value: { kind: 'number', value: 500 }, unit: 'g', scalable: true }],
						optionalAtHome: [],
						covered: true,
						sources: ['Risotto'],
						loose: false,
						optionalOnly: false
					}
				]
			}
		]);
		{
			const store = await setup({
				...files,
				'.shopping-list': './Pasta\nbutter\n',
				'config/sous.toml': 'pantry_subtraction = "subtract"\n'
			});
			await check(store, alice, 'spaghetti');
			let view = await check(store, alice, 'butter');
			expect(view.atHome).toMatchObject([{ name: 'spaghetti', checked: true, sources: ['Pasta'] }]);
			view = await removeChecked(store, alice);
			expect(await store.readData('.shopping-list')).toBe('./Pasta\n');
			expect(view.atHome).toMatchObject([{ name: 'spaghetti', checked: true, sources: ['Pasta'] }]);
			view = await uncheck(store, alice, 'spaghetti');
			expect(view.atHome).toMatchObject([{ name: 'spaghetti', checked: false }]);
		}
		{
			const cases: [Date, string[]][] = [
				[TODAY, ['milk']],
				[new Date('2026-12-13T00:00:00Z'), []]
			];
			for (const [today, atHome] of cases) {
				const view = await viewOf(
					{
						'config/sous.toml': 'pantry_subtraction = "subtract"\n',
						'config/pantry.conf': '[pantry]\nmilk = { quantity = "2%l", expire = "12.12.2026" }\n',
						'.shopping-list': './Shake\n',
						'Shake.cook': '---\ntitle: Shake\n---\n@milk{1%l}\n'
					},
					today
				);
				expect(names(view.atHome)).toEqual(atHome);
			}
		}
		{
			const view = await viewOf({
				'config/sous.toml': 'pantry_subtraction = "subtract"\n',
				'config/pantry.conf': '[pantry]\nrice = "500%g"\nmilk = {}\n',
				'Risotto.cook': '---\ntitle: Risotto\n---\n@rice{500%g}\n',
				'.shopping-list': './Risotto\nrice{1%kg}\nmilk\n'
			});
			expect(view.atHome).toEqual([]);
			expect(items(view)).toMatchObject([
				{ name: 'milk', quantities: [], pantry: 'in stock' },
				{ name: 'rice', quantities: [{ value: { kind: 'number', value: 1 }, unit: 'kg' }], sources: ['Risotto'], loose: true }
			]);
		}
		{
			const store = await setup({ ...files, 'config/sous.toml': 'pantry_subtraction = "show"\n' });
			const view = await shoppingView(store);
			expect(view.atHome).toEqual([]);
			expect(item(view, 'spaghetti')).toMatchObject({ pantry: '500 g' });
			expect(amounts(view, 'carrots')).toEqual([count(4)]);
		}
		{
			const view = await viewOf({
				'config/sous.toml': 'pantry_subtraction = "subtract"\n',
				'config/pantry.conf': '[pantry]\nrice = "500%g"\n',
				'Hand.cook': '---\ntitle: Added by hand\n---\n@rice{500%g}\n',
				'.shopping-list': './Hand\n'
			});
			expect(items(view)).toEqual([]);
			expect(view.atHome).toMatchObject([{ name: 'rice', sources: ['Added by hand'], loose: false, pantry: '500 g' }]);
		}
		{
			const store = await setup({ ...files, 'config/sous.toml': 'pantry_subtraction = "subtract"\n' });
			const view = await shoppingView(store);
			expect(names(view.atHome)).toEqual(['salt', 'spaghetti']);
			expect(view.atHome.at(1)).toMatchObject({ pantry: '500 g', sources: ['Pasta'] });
			expect(amounts(view, 'carrots')).toEqual([count(3)]);
			expect(view.warnings).toEqual([]);
		}
	});
});

const needs = (key: string, quantities: string[] = [], optionalQuantities: string[] = []) => ({ key, quantities, optionalQuantities });
const textOf = (quantities: Quantity[]) => quantities.map((quantity) => quantityText(quantity)).join(' + ');

// What is left to buy of the first shopping item and what is in the basket of each supermarket.
const stateOf = (view: ShoppingView) => {
	const listed = [...items(view), ...view.inBasket].at(0);
	return {
		left: view.inBasket.length > 0 ? null : textOf([...(listed?.quantities ?? []), ...(listed?.optionalQuantities ?? [])]),
		inBasket: listed?.inBasket.map(({ supermarket, quantities }) => `${supermarket} ${textOf(quantities)}`.trim())
	};
};

describe('in basket', () => {
	const LOG = '.shopping-in-basket';
	const AH = 'albert-heijn';
	it('subtracts the amounts of the log from the list, and leaves the amounts that it cannot compare', async () => {
		for (const [list, log, left, inBasket] of [
			['onions{3}', '+ albert-heijn onions{3}\n', null, ['albert-heijn 3']],
			['onions{5}', '+ albert-heijn onions{3}\n', '2', ['albert-heijn 3']],
			['onions{2}', '+ albert-heijn onions{3}\n', null, ['albert-heijn 3']],
			['onions', '+ albert-heijn onions{3}\n', null, ['albert-heijn 3']],
			['onions{300%g}', '+ albert-heijn onions{3}\n', '300 g', ['albert-heijn 3']],
			['onions{2%kg}', '  + \talbert-heijn   Onions {1500%g} \r\n', '0.5 kg', ['albert-heijn 1.5 kg']],
			['onions{4-6}', '+ albert-heijn onions{2-3}\n', '1–3', ['albert-heijn 2–3']],
			['onions{2-3}', '+ albert-heijn onions{2-3}\n', null, ['albert-heijn 2–3']],
			// The log rounds an amount to 3 decimals.
			['onions{2/3%cup}', '+ albert-heijn onions{0.333%cup}\n+ albert-heijn onions{0.333%cup}\n', null, ['albert-heijn ⅔ cup']],
			['onions{1000%g}', '+ albert-heijn onions{0.99%kg}\n', '0.01 kg', ['albert-heijn 990 g']],
			['onions{some}', '+ albert-heijn onions{some}\n', null, ['albert-heijn some']],
			['onions{some}', '+ albert-heijn onions{a few}\n', 'some', ['albert-heijn a few']],
			['onions', '+ albert-heijn onions\n', null, ['albert-heijn']],
			['onions{2}', '+ albert-heijn onions\n', '2', ['albert-heijn']],
			['onions{5}', '+ albert-heijn onions{3}\n+ picnic onions{1}\n', '1', ['albert-heijn 3', 'picnic 1']],
			['onions{4}\nonion{1}', '+ albert-heijn onion{1}\n+ albert-heijn onions{1}\n', '3', ['albert-heijn 2']],
			['onions{5}', '+ albert-heijn onions{3}\n- albert-heijn onions\n+ albert-heijn onions{1}\n', '4', ['albert-heijn 1']],
			['onions{5}', '+ albert-heijn onions{3}\n- picnic onions\n', '2', ['albert-heijn 3']],
			['onions{5}', '+ albert-heijn onions{3}\n= albert-heijn onions\n', '2', []],
			['onions{5}', '+ albert-heijn onions{3}\n= albert-heijn onions\n+ albert-heijn onions{1}\n', '1', ['albert-heijn 1']],
			['onions{5}', '+ albert-heijn onions{3}\n+ picnic onions{1}\n= albert-heijn onions\n', '1', ['picnic 1']],
			['onions{9}', '+ picnic onions{1}\n= picnic onions\n+ picnic onions{2}\n= picnic onions\n', '6', []],
			['onions{5}', '+ albert-heijn onions{3}\n= albert-heijn onions\n- albert-heijn onions\n', '5', []],
			['onions{5}', '= albert-heijn onions\n+ albert-heijn onions{3}\n', '2', ['albert-heijn 3']],
			['onions{5}', '? albert-heijn onions{3}\n+ albert-heijn\n+albert-heijn onions{3}\nx + albert-heijn onions{3}\n', '5', []],
			['./Pasta\n  ? onions{4}\nonions{1}', '+ albert-heijn onions{2}\n', '3', ['albert-heijn 2']],
			['./Pasta\n  ? onions{4}\nonions{1}', '+ albert-heijn onions{5}\n', null, ['albert-heijn 5']]
		] as const) {
			const store = await bare({
				'Pasta.cook': 'Cook.\n',
				'config/aisle.conf': '[produce]\nonions|onion\n',
				'.shopping-list': `${list}\n`,
				[LOG]: log
			});
			expect(stateOf(await shoppingView(store)), `${list} with ${log}`).toEqual({ left, inBasket });
		}
	});

	it('subtracts the pantry first, and shows a checked item as checked', async () => {
		const files = {
			'config/sous.toml': 'pantry_subtraction = "subtract"\n',
			'Pasta.cook': '@rice{5%kg} @salt{1%g}\n',
			'config/pantry.conf': '[pantry]\nrice = "1%kg"\nsalt = "1%kg"\n',
			'.shopping-list': './Pasta\n',
			[LOG]: '+ albert-heijn rice{3%kg}\n+ albert-heijn salt{1%g}\n'
		};
		const view = await shoppingView(await bare(files));
		expect(view.aisles).toMatchObject([{ items: [{ name: 'rice', quantities: [{ value: { value: 1 } }] }] }]);
		expect(names(view.inBasket)).toEqual(['salt']);
		expect(view.atHome).toEqual([]);
		const checked = await shoppingView(await bare({ ...files, '.shopping-checked': '+ rice\n' }));
		expect(item(checked, 'rice')).toMatchObject({ checked: true, inBasket: [], quantities: [{ value: { value: 4 } }] });
	});

	it('marks at most the amount that is left to buy, as the user, and nothing that is not left to buy', async () => {
		const store = await setup({
			'.shopping-list': './Pasta\n  ? parmesan{50%g}\nzucchini{4}\nmilk{1%l}\neggs\nsalt{3%g}\nrice{1%kg}\nbread\n',
			'.shopping-checked': '+ bread\n'
		});
		const view = await markInBasket(store, alice, AH, [
			needs('zucchini', ['3']),
			needs('spaghetti', ['500%g']),
			needs('parmesan', [], ['50%g']),
			needs('milk', ['2']),
			needs('eggs', ['6']),
			needs('salt'),
			needs('bread'),
			needs('gone', ['1'])
		]);
		expect(await store.readData(LOG)).toBe(
			'+ albert-heijn zucchini{3}\n+ albert-heijn salt\n+ albert-heijn eggs\n+ albert-heijn parmesan{50%g}\n+ albert-heijn spaghetti{200%g}\n'
		);
		expect(names(view.inBasket)).toEqual(['eggs', 'parmesan', 'spaghetti']);
		expect(amounts(view, 'zucchini')).toEqual([count(2)]);
		expect(view).toEqual(await shoppingView(store));

		await markInBasket(store, alice, AH, [needs('spaghetti', ['200%g'])]);
		await markInBasket(store, alice, 'picnic', [needs('zucchini', ['9'])]);
		await store.flush();
		expect(git(directoryOf(store), 'log', '-1', '--format=%an|%s', '--name-only').trim()).toBe(
			`Alice|Mark items as in basket\n\n.gitattributes\n${LOG}`
		);
		await markInBasket(store, alice, AH, [needs('gone', ['1'])]);
		expect(store.syncStatus().pendingChanges).toBe(0);
		expect(await store.readData(LOG)).toMatch(/\}\n\+ picnic zucchini\{2\}\n$/v);
	});

	it('records the amounts that the user saw, also if the need changed, but not for an item that is checked off or gone', async () => {
		const files = {
			'config/sous.toml': 'pantry_subtraction = "subtract"\n',
			'Soup.cook': 'Boil @leek{2} @salt{1%g}.\n',
			'config/pantry.conf': '[pantry]\nsalt = "1%kg"\n',
			'.shopping-list': './Soup\nzucchini{2}\nmilk{1%l}\neggs\nbread\n',
			'.shopping-checked': '+ bread\n',
			[LOG]: '+ albert-heijn milk{1%l}\n'
		};
		const store = await bare(files);
		await recordInBasket(store, alice, 'picnic', [
			needs('leek', ['1'], ['3']),
			needs('zucchini', ['5']),
			needs('eggs'),
			needs('milk', ['1%l']),
			needs('salt', ['1%g']),
			needs('bread'),
			needs('gone', ['1'])
		]);
		expect(await store.readData(LOG)).toBe(
			`${files[LOG]}+ picnic leek{4}\n+ picnic zucchini{5}\n+ picnic eggs\n+ picnic milk{1%l}\n+ picnic salt{1%g}\n`
		);
		await store.flush();
		expect(git(directoryOf(store), 'log', '-1', '--format=%an|%s', '--name-only').trim()).toBe(
			`Alice|Mark items as in basket\n\n.gitattributes\n${LOG}`
		);
		await recordInBasket(store, alice, 'picnic', [needs('gone', ['1'])]);
		expect(store.syncStatus().pendingChanges).toBe(0);
	});

	it('ends the state at each supermarket with a check-off or an uncheck, and with Clear list', async () => {
		const log = '+ albert-heijn courgette{3}\n+ picnic zucchini{1}\n+ albert-heijn milk{1%l}\n';
		const files = { '.shopping-list': 'zucchini{5}\nmilk{1%l}\nbread\n', [LOG]: log };
		const ended = '- picnic zucchini\n- albert-heijn courgette\n';
		for (const change of [check, uncheck]) {
			const store = await setup(files);
			// A log line can have a synonym, so Sous looks under each name of the shopping item.
			await addLooseItems(store, alice, ['courgette']);
			const view = await change(store, alice, 'zucchini');
			expect(await store.readData(LOG)).toBe(`${log}${ended}`);
			expect(item(view, 'zucchini')).toMatchObject({ inBasket: [], quantities: [count(5)] });
			expect(names(view.inBasket)).toEqual(['milk']);
			await store.flush();
			expect(lastCommit(store)).toMatch(/^Add courgette to the shopping list; (?:Check off|Uncheck) shopping$/v);
			await change(store, alice, 'bread');
			await change(store, alice, 'zucchini');
			expect(await store.readData(LOG)).toBe(`${log}${ended}`);
		}
		const store = await setup(files);
		await clear(store, alice);
		expect(await store.readData(LOG)).toBe('');
		expect(lastCommit(store)).toBe('Clear the shopping list');
		const without = await setup({ '.shopping-list': 'milk\n' });
		await check(without, alice, 'milk');
		await clear(without, alice);
		expect(without.dataExists(LOG)).toBe(false);
	});

	it('checks off the items of an order that arrived, and keeps an item with a missing amount or in a different basket', async () => {
		const log =
			'+ albert-heijn milk{1%l}\n+ albert-heijn courgette{2}\n+ albert-heijn zucchini{1}\n+ albert-heijn eggs{3}\n+ picnic eggs{2}\n+ picnic bread\n';
		const store = await setup({ '.shopping-list': 'milk{1%l}\nzucchini{4}\ncourgette\neggs{5}\nbread\nrice\n', [LOG]: log });
		const pantry = await store.readData('config/pantry.conf');
		const view = await orderArrived(store, alice, AH);
		expect(await store.readData('.shopping-checked')).toBe('+ milk\n');
		const arrived = '- albert-heijn milk\n= albert-heijn zucchini\n= albert-heijn courgette\n= albert-heijn eggs\n';
		expect(await store.readData(LOG)).toBe(log + arrived);
		expect(item(view, 'milk')).toMatchObject({ checked: true, inBasket: [] });
		expect(item(view, 'zucchini')).toMatchObject({ checked: false, inBasket: [], quantities: [count(1)] });
		expect(view.inBasket).toMatchObject([
			{ name: 'bread', checked: false, inBasket: [{ supermarket: 'picnic' }] },
			{ name: 'eggs', checked: false, inBasket: [{ supermarket: 'picnic', quantities: [count(2)] }] }
		]);
		expect(await store.readData('config/pantry.conf')).toBe(pantry);

		await store.flush();
		expect(lastCommit(store)).toBe('Check off an order that arrived');
		await orderArrived(store, alice, AH);
		expect(store.syncStatus().pendingChanges).toBe(0);
		const last = await orderArrived(store, alice, 'picnic');
		expect(last.inBasket).toEqual([]);
		expect(await store.readData('.shopping-checked')).toBe('+ milk\n+ eggs\n+ bread\n');
		// An uncheck also ends an amount that arrived.
		const unchecked = await uncheck(store, alice, 'zucchini');
		expect(amounts(unchecked, 'zucchini')).toEqual([count(4)]);
	});

	it('shows an item as already at home when the amount that arrived covers a need that became smaller', async () => {
		const store = await setup({ '.shopping-list': 'eggs{5}\n', [LOG]: '+ albert-heijn eggs{3}\n= albert-heijn eggs\n' });
		const view = await setQuantity(store, alice, await referenceAt(store, 0), count(3));
		expect(view).toMatchObject({ aisles: [], inBasket: [], atHome: [{ name: 'eggs', checked: false, uses: [{ covered: false }] }] });
		const larger = await setQuantity(store, alice, await referenceAt(store, 0), count(4));
		expect(amounts(larger, 'eggs')).toEqual([count(1)]);
	});

	it('puts the whole amount of an item back on the list, at each supermarket, without a check-off', async () => {
		const log = '+ albert-heijn courgette{1}\n= albert-heijn courgette\n+ picnic zucchini{2}\n+ picnic milk{1%l}\n';
		const store = await setup({ '.shopping-list': 'zucchini{5}\ncourgette\nmilk{1%l}\n', [LOG]: log });
		const view = await putBack(store, alice, 'zucchini');
		expect(item(view, 'zucchini')).toMatchObject({ checked: false, inBasket: [], quantities: [count(5)] });
		expect(names(view.inBasket)).toEqual(['milk']);
		expect(await store.readData(LOG)).toBe(`${log}- picnic zucchini\n- albert-heijn courgette\n`);
		expect(await store.readData('.shopping-checked')).toBe('');
		await store.flush();
		expect(lastCommit(store)).toBe('Put an item back on the shopping list');
		await expect(putBack(store, alice, 'gone')).rejects.toMatchObject({ status: 404 });
	});

	it('drops the lines of names that are no longer on the list with Remove checked', async () => {
		const store = await setup({
			'.shopping-list': 'milk\nCourgette{5}\n',
			'.shopping-checked': '+ milk\n',
			[LOG]:
				'+ albert-heijn milk\nunreadable\n+ albert-heijn  Courgette {3}\n+ picnic gone{1}\n= albert-heijn courgette\n- albert-heijn milk\n'
		});
		const view = await removeChecked(store, alice);
		expect(await store.readData(LOG)).toBe('+ albert-heijn  Courgette {3}\n= albert-heijn courgette\n');
		expect(amounts(view, 'zucchini')).toEqual([count(2)]);
		const without = await setup({ '.shopping-list': 'milk\n', '.shopping-checked': '+ milk\n' });
		await removeChecked(without, alice);
		expect(without.dataExists(LOG)).toBe(false);
	});
});

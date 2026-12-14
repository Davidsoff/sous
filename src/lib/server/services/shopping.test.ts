import { afterEach, describe, expect, it } from 'vitest';
import type { RecipeStore } from '../store';
import { alice, git } from '../test-helpers';
import {
	addItems,
	addReferences,
	clearList,
	entryLabel,
	readMenu,
	removeChecked,
	removeEntry,
	removeItems,
	setChecked,
	shoppingLoader,
	shoppingView,
	updateEntry
} from './shopping';
import { holdFirstRead, seededStore } from './test-store';

const bob = { name: 'Bob', email: 'bob@test' };

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
	await cleanup?.();
	cleanup = null;
});

async function setup(files: Record<string, string> = {}): Promise<RecipeStore> {
	const seeded = await seededStore({
		'Pasta.cook': '---\ntitle: Pasta\nservings: 2\n---\nCook @spaghetti{200%g} with @courgette{1}.\n',
		'Soup.cook': '---\nservings: 4\n---\nBoil @water{1%l} with @salt and @carrots{4}.\n',
		'Plans/2026-W49.menu': '== Monday (2026-11-30) ==\nDinner: @./Pasta{4%servings}, @bread{1}\n',
		'config/aisle.conf': '[produce]\nzucchini|courgette\ncarrots\n\n[pantry]\nsalt\n',
		'config/pantry.conf': '[pantry]\nsalt = "1%kg"\n',
		...files
	});
	cleanup = seeded.cleanup;
	return seeded.store;
}

const names = (rows: { name: string }[]) => rows.map((r) => r.name);

const row = (view: Awaited<ReturnType<typeof shoppingView>>, name: string) =>
	view.groups.flatMap((g) => g.rows).find((r) => r.name === name);

describe('entryLabel', () => {
	it('gives the file name without the folders or a .menu ending', () => {
		expect(entryLabel('Plans/2026/2026-W49.menu')).toBe('2026-W49');
		expect(entryLabel('Mains/Pasta')).toBe('Pasta');
		expect(entryLabel('Pasta.menu.cook')).toBe('Pasta.menu.cook');
		expect(entryLabel('Week.menu')).toBe('Week');
	});
});

describe('shopping service', () => {
	it('starts empty', async () => {
		const store = await setup();
		expect(await shoppingView(store)).toEqual({ entries: [], groups: [], atHome: [], missing: [], warnings: [] });
	});

	it('loads recipes and menus', async () => {
		const store = await setup();
		const loader = shoppingLoader(store);
		const loaded = await loader.recipe('Pasta');
		expect(loaded?.meta.title).toBe('Pasta');
		expect(await loader.menu('Pasta')).toBeNull();
		expect(await loader.menu('../x.menu')).toBeNull();
		expect(await loader.menu('Plans/Nope.menu')).toBeNull();
		const menu = await readMenu(store, 'Plans/2026-W49.menu');
		expect(menu?.days).toHaveLength(1);
	});

	it('adds recipes, menus and items and groups them by aisle', async () => {
		const store = await setup();
		await addReferences(store, alice, [
			{ path: 'Soup', quantity: { value: { kind: 'number', value: 2 }, unit: null, scalable: true } },
			{ path: 'Plans/2026-W49.menu', quantity: null }
		]);
		await addReferences(store, alice, [{ path: 'Plans/2026-W49.menu', quantity: null }]);
		await addItems(store, alice, ['2 l milk', '  ', 'carrots']);
		const view = await shoppingView(store);
		expect(view.entries).toEqual([
			{
				index: 0,
				kind: 'recipe',
				path: 'Soup',
				label: 'Soup',
				quantity: { value: { kind: 'number', value: 2 }, unit: null, scalable: true },
				found: true
			},
			{ index: 1, kind: 'menu', path: 'Plans/2026-W49.menu', label: '2026-W49', quantity: null, found: true },
			{
				index: 2,
				kind: 'item',
				path: null,
				label: 'milk',
				quantity: { value: { kind: 'number', value: 2 }, unit: 'l', scalable: true },
				found: true
			},
			{ index: 3, kind: 'item', path: null, label: 'carrots', quantity: null, found: true }
		]);
		expect(view.groups.map((g) => [g.name, g.rows.map((r) => r.name)])).toEqual([
			['produce', ['zucchini', 'carrots']],
			['pantry', ['salt']],
			['Other', ['bread', 'milk', 'spaghetti', 'water']]
		]);
		expect(row(view, 'carrots')?.sources).toEqual(['Soup', 'Added by hand']);
		expect(row(view, 'spaghetti')?.quantities).toEqual([{ value: { kind: 'number', value: 400 }, unit: 'g', scalable: true }]);
		expect(row(view, 'salt')?.pantry).toBe('1 kg');
		const log = git(store.root, 'log', '--format=%s').split('\n');
		expect(log[0]).toBe('Merge shopping check-offs from every device');
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe(
			'Add Soup, 2026-W49 to the shopping list; Add milk, carrots to the shopping list'
		);
		expect(await store.readData('.shopping-list')).toBe('./Soup{2}\n./Plans/2026-W49.menu\nmilk{2%l}\ncarrots\n');
	});

	it('adds a menu even when a hand-typed item has the same text as its path', async () => {
		const store = await setup();
		await addItems(store, alice, ['Plans/2026-W49.menu']);
		await addReferences(store, alice, [{ path: 'Plans/2026-W49.menu', quantity: null }]);
		const view = await shoppingView(store);
		expect(view.entries.map((e) => e.kind)).toEqual(['item', 'menu']);
		expect(await store.readData('.shopping-list')).toBe('Plans/2026-W49.menu\n./Plans/2026-W49.menu\n');
	});

	it('refuses things that do not exist', async () => {
		const store = await setup();
		await expect(addReferences(store, alice, [{ path: 'Nope', quantity: null }])).rejects.toMatchObject({ status: 404 });
		await expect(addReferences(store, alice, [{ path: 'Plans/Nope.menu', quantity: null }])).rejects.toMatchObject({ status: 404 });
		await expect(updateEntry(store, alice, 0, null)).rejects.toMatchObject({ status: 404 });
		await expect(removeEntry(store, alice, 0)).rejects.toMatchObject({ status: 404 });
		await addItems(store, alice, ['', ' ']);
		await addReferences(store, alice, []);
		expect(store.syncStatus().pendingChanges).toBe(0);
	});

	it('marks missing recipes and broken files', async () => {
		const store = await setup({ '.shopping-list': './Gone\n', 'config/pantry.conf': 'not toml [' });
		const view = await shoppingView(store);
		expect(view.entries[0]).toMatchObject({ kind: 'recipe', label: 'Gone', found: false });
		expect(view.missing).toEqual(['Gone']);
		expect(view.warnings).toEqual(['config/pantry.conf could not be read, so pantry stock is not shown']);
	});

	it('updates and removes entries', async () => {
		const store = await setup({ '.shopping-list': './Soup\n./Plans/2026-W49.menu\nmilk\n' });
		await updateEntry(store, alice, 0, { value: { kind: 'number', value: 3 }, unit: null, scalable: true });
		await removeEntry(store, alice, 2);
		await removeEntry(store, alice, 1);
		expect(await store.readData('.shopping-list')).toBe('./Soup{3}\n');
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe(
			'Update shopping list; Remove milk from the shopping list; Remove 2026-W49 from the shopping list'
		);
	});

	it('checks items off and clears the list', async () => {
		const store = await setup({ '.shopping-list': './Soup\nmilk\nbutter\n' });
		await setChecked(store, alice, ['carrots', 'Milk', ' '], true);
		await setChecked(store, alice, [], true);
		await setChecked(store, alice, ['carrots'], false);
		expect(await store.readData('.shopping-checked')).toBe('+ carrots\n+ Milk\n- carrots\n');
		let view = await shoppingView(store);
		expect(row(view, 'milk')?.checked).toBe(true);
		expect(row(view, 'carrots')?.checked).toBe(false);

		await setChecked(store, alice, ['zucchini', 'water', 'gone'], true);
		await removeChecked(store, alice);
		expect(await store.readData('.shopping-list')).toBe('./Soup\nbutter\n');
		expect(await store.readData('.shopping-checked')).toBe('+ water\n');
		view = await shoppingView(store);
		expect(row(view, 'water')?.checked).toBe(true);

		await clearList(store, alice);
		expect(await store.readData('.shopping-list')).toBe('');
		expect(await store.readData('.shopping-checked')).toBe('');
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe('Clear the shopping list');
	});

	it('removes items typed by hand, also under an aisle synonym', async () => {
		const store = await setup({ '.shopping-list': './Pasta\ncourgette{2}\nmilk\nZucchini\n' });
		await removeItems(store, alice, ['Zucchini ']);
		expect(await store.readData('.shopping-list')).toBe('./Pasta\nmilk\n');
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe('Remove courgette, Zucchini from the shopping list');
		await expect(removeItems(store, alice, ['zucchini', ' '])).rejects.toThrow('That item is no longer on the list');
		await removeItems(store, alice, ['', 'MILK']);
		expect(await store.readData('.shopping-list')).toBe('./Pasta\n');
	});

	it('names every synonym a row was checked under, so all of them can be unchecked', async () => {
		const store = await setup({ '.shopping-list': './Pasta\n' });
		await setChecked(store, alice, ['courgette'], true);
		let zucchini = row(await shoppingView(store), 'zucchini');
		expect(zucchini?.checked).toBe(true);
		expect(zucchini?.names).toEqual(['zucchini', 'courgette']);
		await setChecked(store, alice, zucchini!.names, false);
		zucchini = row(await shoppingView(store), 'zucchini');
		expect(zucchini?.checked).toBe(false);
	});

	it('scales a menu on the list by its amount', async () => {
		const store = await setup({ '.shopping-list': './Plans/2026-W49.menu{2}\n' });
		const view = await shoppingView(store);
		expect(view.entries[0]).toMatchObject({ kind: 'menu', quantity: { value: { kind: 'number', value: 2 } } });
		expect(row(view, 'spaghetti')?.quantities).toEqual([{ value: { kind: 'number', value: 800 }, unit: 'g', scalable: true }]);
		expect(row(view, 'bread')?.quantities).toEqual([{ value: { kind: 'number', value: 2 }, unit: null, scalable: true }]);
	});

	it('keeps check-offs made under an aisle name', async () => {
		const store = await setup({ '.shopping-list': './Pasta\n' });
		await setChecked(store, alice, ['zucchini'], true);
		await removeChecked(store, alice);
		expect(await store.readData('.shopping-checked')).toBe('+ zucchini\n');
	});

	it('removes checked items typed by hand through their aisle names', async () => {
		const store = await setup({
			'config/aisle.conf': '[Dairy]\nMilk|whole milk\n',
			'.shopping-list': 'whole milk{1%l}\n',
			'.shopping-checked': '+ milk\n'
		});
		expect(row(await shoppingView(store), 'Milk')?.checked).toBe(true);
		await removeChecked(store, alice);
		expect(await store.readData('.shopping-list')).toBe('');
		expect(row(await shoppingView(store), 'Milk')).toBeUndefined();
		expect(await store.readData('.shopping-checked')).toBe('');
	});

	it('removes a checked row by any merged name and keeps recipe needs and unchecked items', async () => {
		const store = await setup({
			'config/aisle.conf': '[produce]\nzucchini|courgette\n\n[Dairy]\nMilk|whole milk|skim milk\n',
			'.shopping-list': './Pasta\nwhole milk\nskim milk{1%l}\nZucchini\nbutter\nflour\n',
			'.shopping-checked': '+ skim milk\n+ courgette\n+ butter\n+ flour\n- flour\n'
		});
		await removeChecked(store, alice);
		expect(await store.readData('.shopping-list')).toBe('./Pasta\nflour\n');
		expect(await store.readData('.shopping-checked')).toBe('+ courgette\n');
		expect(row(await shoppingView(store), 'zucchini')?.checked).toBe(true);
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe('Remove checked items from the shopping list');
	});

	it('keeps both of two additions made at the same time', async () => {
		const store = await setup({ '.shopping-list': '' });
		const { reached, release } = holdFirstRead(store, '.shopping-list');
		const first = addItems(store, alice, ['apples']);
		await reached;
		const second = addItems(store, bob, ['bananas']);
		release();
		await Promise.all([first, second]);
		expect(await store.readData('.shopping-list')).toBe('apples\nbananas\n');
		await store.flush();
		expect(git(store.root, 'log', '-2', '--format=%an %s').trim().split('\n')).toEqual([
			'Bob Add bananas to the shopping list',
			'Alice Add apples to the shopping list'
		]);
	});

	it('says which recipe, menu or item is gone', async () => {
		const store = await setup({ '.shopping-list': 'milk\n' });
		await expect(addReferences(store, alice, [{ path: 'Nope', quantity: null }])).rejects.toThrow('Nope does not exist');
		await expect(addReferences(store, alice, [{ path: 'Plans/Nope.menu', quantity: null }])).rejects.toThrow(
			'Plans/Nope.menu does not exist'
		);
		await expect(updateEntry(store, alice, 1, null)).rejects.toThrow('That item is no longer on the list');
		await expect(removeEntry(store, alice, 1)).rejects.toThrow('That item is no longer on the list');
	});

	it('refuses a negative index and keeps the list', async () => {
		const store = await setup({ '.shopping-list': 'milk\neggs\n' });
		await expect(updateEntry(store, alice, -1, null)).rejects.toMatchObject({ status: 404 });
		await expect(removeEntry(store, alice, -1)).rejects.toMatchObject({ status: 404 });
		expect(await store.readData('.shopping-list')).toBe('milk\neggs\n');
	});

	it('drops only the final .menu from a menu name', async () => {
		const store = await setup({ 'Plans/x.menu-2.menu': '== Monday (2026-11-30) ==\n@bread{1}\n', '.shopping-list': './Plans/Gone.menu\n' });
		await addReferences(store, alice, [{ path: 'Plans/x.menu-2.menu', quantity: null }]);
		expect(await store.readData('.shopping-list')).toBe('./Plans/Gone.menu\n./Plans/x.menu-2.menu\n');
		const view2 = await shoppingView(store);
		expect(view2.entries.map((e) => [e.label, e.found])).toEqual([
			['Gone', false],
			['x.menu-2', true]
		]);
		await removeEntry(store, alice, 1);
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe(
			'Add x.menu-2 to the shopping list; Remove x.menu-2 from the shopping list'
		);
	});

	it('shows the list without pantry stock when the pantry file is broken', async () => {
		const store = await setup({ '.shopping-list': 'salt\n', 'config/pantry.conf': 'not toml [' });
		const view = await shoppingView(store);
		expect(row(view, 'salt')).toMatchObject({ pantry: null });
		expect(view.warnings).toEqual(['config/pantry.conf could not be read, so pantry stock is not shown']);
	});

	it('commits check-offs with a message for each direction and skips empty ones', async () => {
		const store = await setup();
		await setChecked(store, alice, [' ', ''], true);
		expect(store.syncStatus().pendingChanges).toBe(0);
		await setChecked(store, alice, ['milk'], true);
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe('Check off shopping');
		await setChecked(store, alice, ['milk'], false);
		await store.flush();
		expect(git(store.root, 'log', '-1', '--format=%s').trim()).toBe('Uncheck shopping');
	});

	it('keeps the list as it was when a change fails', async () => {
		const store = await setup({ '.shopping-list': 'milk\n' });
		await expect(
			addReferences(store, alice, [
				{ path: 'Soup', quantity: null },
				{ path: 'Nope', quantity: null }
			])
		).rejects.toMatchObject({ status: 404 });
		await expect(updateEntry(store, alice, 3, null)).rejects.toMatchObject({ status: 404 });
		expect(await store.readData('.shopping-list')).toBe('milk\n');
		expect(store.syncStatus().pendingChanges).toBe(0);
	});

	describe('with pantry subtraction', () => {
		const files = {
			'.shopping-list': './Pasta\n./Soup\n',
			'config/pantry.conf': '[pantry]\nsalt = "1%kg"\nspaghetti = "500%g"\ncarrots = "1"\n'
		};

		it('takes the pantry off the list when config/sous.toml says subtract', async () => {
			const store = await setup({ ...files, 'config/sous.toml': 'pantry_subtraction = "subtract"\n' });
			const view = await shoppingView(store);
			expect(names(view.atHome)).toEqual(['salt', 'spaghetti']);
			expect(view.atHome.at(1)).toMatchObject({ pantry: '500 g', sources: ['Pasta'] });
			expect(row(view, 'carrots')?.quantities).toEqual([{ value: { kind: 'number', value: 3 }, unit: null, scalable: true }]);
			expect(view.warnings).toEqual([]);
		});

		it('only adds a pantry note in Show mode', async () => {
			const store = await setup({ ...files, 'config/sous.toml': 'pantry_subtraction = "show"\n' });
			const view = await shoppingView(store);
			expect(view.atHome).toEqual([]);
			expect(row(view, 'spaghetti')).toMatchObject({ pantry: '500 g' });
			expect(row(view, 'carrots')?.quantities).toEqual([{ value: { kind: 'number', value: 4 }, unit: null, scalable: true }]);
		});

		it('uses Show mode and warns when config/sous.toml cannot be read', async () => {
			const store = await setup({ ...files, 'config/sous.toml': 'pantry_subtraction = "hide"\n' });
			const view = await shoppingView(store);
			expect(view.atHome).toEqual([]);
			expect(row(view, 'spaghetti')).toMatchObject({ pantry: '500 g' });
			expect(view.warnings).toEqual([
				'config/sous.toml cannot be read, so pantry subtraction is off: pantry_subtraction is "hide", but it must be "show" or "subtract"'
			]);
		});

		it('checks off and removes checked shopping items that are already at home', async () => {
			const store = await setup({
				...files,
				'.shopping-list': './Pasta\nbutter\n',
				'config/sous.toml': 'pantry_subtraction = "subtract"\n'
			});
			const atHome = async () => {
				const view = await shoppingView(store);
				return view.atHome;
			};
			await setChecked(store, alice, ['spaghetti', 'butter'], true);
			expect(await atHome()).toMatchObject([{ name: 'spaghetti', checked: true, sources: ['Pasta'] }]);
			await removeChecked(store, alice);
			expect(await store.readData('.shopping-list')).toBe('./Pasta\n');
			expect(await atHome()).toMatchObject([{ name: 'spaghetti', checked: true, sources: ['Pasta'] }]);
			await setChecked(store, alice, ['spaghetti'], false);
			expect(await atHome()).toMatchObject([{ name: 'spaghetti', checked: false }]);
		});
	});
});

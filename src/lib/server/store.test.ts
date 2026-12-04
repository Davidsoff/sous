import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { encodePath, Mutex, RecipeStore, SHOPPING_CHECKED, StoreError, summarize } from './store';
import { parseRecipe } from './cooklang/parse';
import { alice, committer, git, remoteWithRecipes, repoAt, tempDir } from './test-helpers';

let root: { dir: string; cleanup: () => void };
const stores: RecipeStore[] = [];

const options = { commitDelayMs: 10_000, syncDelayMs: 10_000, syncIntervalMs: 0, appAuthor: committer };

function storeAt(dir: string, remote: string | null): RecipeStore {
	const store = new RecipeStore(repoAt(dir, remote), options);
	stores.push(store);
	return store;
}

function subjects(dir: string): string[] {
	return git(dir, 'log', '--format=%s').trim().split('\n');
}

beforeEach(() => {
	root = tempDir();
});
afterEach(async () => {
	for (const store of stores.splice(0)) await store.stop().catch(() => undefined);
	root.cleanup();
});

describe('Mutex', () => {
	it('runs one task at a time and survives failures', async () => {
		const mutex = new Mutex();
		const order: string[] = [];
		const slow = mutex.run(async () => {
			await new Promise((r) => setTimeout(r, 20));
			order.push('slow');
		});
		const failing = mutex.run(async () => {
			order.push('failing');
			throw new Error('boom');
		});
		const fast = mutex.run(async () => {
			order.push('fast');
			return 42;
		});
		await slow;
		await expect(failing).rejects.toThrow('boom');
		expect(await fast).toBe(42);
		expect(order).toEqual(['slow', 'failing', 'fast']);
	});
});

describe('summarize', () => {
	it('falls back to the file name and remote images', () => {
		const parsed = parseRecipe('---\nimage: https://x/y.jpg\n---\nAdd @salt, @-water{1%l}, @&salt{1}, @pepper.');
		const summary = summarize('Soups/Broth', parsed, null);
		expect(summary).toMatchObject({
			path: 'Soups/Broth',
			name: 'Broth',
			folder: 'Soups',
			title: 'Broth',
			image: 'https://x/y.jpg',
			ingredients: ['salt', 'pepper'],
			hasErrors: false
		});
		expect(summarize('A', parseRecipe('---\nimage: local.jpg\n---\nx'), null).image).toBeNull();
		expect(summarize('A', parsed, '/images/A.jpg').image).toBe('/images/A.jpg');
	});
	it('encodes paths for URLs', () => {
		expect(encodePath('Soups/Pea & Ham')).toBe('Soups/Pea%20%26%20Ham');
	});
});

describe('RecipeStore', () => {
	it('indexes recipes, folders and images on start', async () => {
		const remote = remoteWithRecipes(root.dir, {
			'Mains/Pasta.cook': '---\ntitle: Pasta Carbonara\ntags: [quick]\n---\nCook @spaghetti{200%g}.\n',
			'Mains/Pasta.jpg': 'jpeg',
			'Soup.cook': 'Boil @water.\n',
			'Desserts/Cakes/Brownies.cook': 'Bake @chocolate.\n',
			'.hidden/Secret.cook': 'x\n',
			'Plans/Week.menu': '== Monday ==\n'
		});
		const store = storeAt(join(root.dir, 'clone'), remote);
		await store.start();
		expect(store.list().map((s) => s.path)).toEqual(['Desserts/Cakes/Brownies', 'Mains/Pasta', 'Soup']);
		expect(store.folders()).toEqual(['Desserts', 'Desserts/Cakes', 'Mains']);
		const pasta = store.list()[1];
		expect(pasta.title).toBe('Pasta Carbonara');
		expect(pasta.image).toMatch(/^\/images\/Mains\/Pasta\.jpg\?v=\d+$/);
		expect(readFileSync(join(store.root, '.gitattributes'), 'utf8')).toBe(`${SHOPPING_CHECKED} merge=union\n`);
		expect(store.syncStatus()).toMatchObject({ remote: true, lastError: null, syncing: false });
		expect(store.syncStatus().lastSync).not.toBeNull();
	});

	it('creates, updates, renames and deletes recipes as commits', async () => {
		const store = storeAt(join(root.dir, 'local'), null);
		await store.start();
		const summary = await store.save('Soup', '---\ntitle: Soup\n---\nBoil @water.', alice);
		expect(summary.title).toBe('Soup');
		expect(readFileSync(join(store.root, 'Soup.cook'), 'utf8')).toBe('---\ntitle: Soup\n---\nBoil @water.\n');
		await expect(store.save('Soup', 'again', alice)).rejects.toMatchObject({ status: 409 });

		await store.save('Soup', 'Boil @water{1%l}.\n', alice, { previousPath: 'Soup' });
		expect((await store.get('Soup'))?.parsed.ingredients[0].quantity).not.toBeNull();

		writeFileSync(join(store.root, 'Soup.png'), 'png');
		await store.save('Soups/Tomato Soup', 'Boil @tomatoes.\n', alice, { previousPath: 'Soup' });
		expect(store.exists('Soup')).toBe(false);
		expect(existsSync(join(store.root, 'Soups/Tomato Soup.png'))).toBe(true);
		expect(store.list().map((s) => s.path)).toEqual(['Soups/Tomato Soup']);

		await store.save('Bread', 'Bake @flour.\n', alice);
		await expect(store.save('Bread', 'x', alice, { previousPath: 'Soups/Tomato Soup' })).rejects.toMatchObject({ status: 409 });
		await expect(store.save('X', 'x', alice, { previousPath: 'Nope' })).rejects.toMatchObject({ status: 404 });
		await expect(store.save('Nope', 'x', alice, { previousPath: 'Nope' })).rejects.toMatchObject({ status: 404 });
		expect(store.exists('Nope')).toBe(false);

		await store.delete('Soups/Tomato Soup', alice);
		expect(existsSync(join(store.root, 'Soups/Tomato Soup.png'))).toBe(false);
		await expect(store.delete('Soups/Tomato Soup', alice)).rejects.toBeInstanceOf(StoreError);

		expect(subjects(store.root)).toEqual([
			'Delete Soups/Tomato Soup',
			'Add Bread',
			'Rename Soups/Tomato Soup',
			'Update Soup',
			'Add Soup',
			'Merge shopping check-offs from every device'
		]);
		expect(git(store.root, 'log', '-1', '--format=%an').trim()).toBe('Alice');
		expect(await store.get('Soups/Tomato Soup')).toBeNull();
	});

	it('keeps history and old versions', async () => {
		const store = storeAt(join(root.dir, 'local'), null);
		await store.start();
		await store.save('Soup', 'Boil @water{1%l}.\nAdd @salt.\nServe hot.\n', alice);
		await store.save('Soup', 'Boil @water{2%l}.\nAdd @salt.\nServe hot.\n', alice, { previousPath: 'Soup', message: 'More water' });
		const history = await store.history('Soup');
		expect(history.map((h) => h.message)).toEqual(['More water', 'Add Soup']);
		expect(await store.revision('Soup', history[1].hash)).toContain('{1%l}');
	});

	it('stores one photo per recipe', async () => {
		const store = storeAt(join(root.dir, 'local'), null);
		await store.start();
		await store.save('Soup', 'x', alice);
		await store.saveImage('Soup', new Uint8Array([1, 2]), 'png', alice);
		const summary = await store.saveImage('Soup', new Uint8Array([3]), 'jpg', alice);
		expect(summary.image).toMatch(/^\/images\/Soup\.jpg/);
		expect(existsSync(join(store.root, 'Soup.png'))).toBe(false);
		expect((await store.findImage('Soup'))?.ext).toBe('jpg');
		await expect(store.saveImage('Nope', new Uint8Array(), 'jpg', alice)).rejects.toMatchObject({ status: 404 });
	});

	it('groups data edits into one commit', async () => {
		const store = storeAt(join(root.dir, 'local'), null);
		await store.start();
		await store.writeData('.shopping-list', './Soup\n', alice, 'Update shopping list');
		await store.appendData('.shopping-checked', '+ salt\n', alice, 'Check off items');
		await store.appendData('.shopping-checked', '+ pepper\n', alice, 'Check off items');
		expect(store.syncStatus().pendingChanges).toBe(2);
		expect(await store.readData('.shopping-checked')).toBe('+ salt\n+ pepper\n');
		await store.flush();
		expect(subjects(store.root)[0]).toBe('Update shopping list; Check off items');
		expect(store.syncStatus().pendingChanges).toBe(0);

		await store.writeData('config/aisle.conf', '[produce]\n', alice, 'Update aisles', 'now');
		expect(subjects(store.root)[0]).toBe('Update aisles');
		expect(store.dataExists('config/aisle.conf')).toBe(true);
		await store.deleteData('config/aisle.conf', alice, 'Remove aisles');
		expect(subjects(store.root)[0]).toBe('Remove aisles');
		expect(await store.readData('config/aisle.conf')).toBe('');
	});

	it('commits grouped edits after the delay', async () => {
		const store = new RecipeStore(repoAt(join(root.dir, 'local'), null), { ...options, commitDelayMs: 20 });
		stores.push(store);
		await store.start();
		await store.writeData('.shopping-list', 'salt\n', alice, 'Update shopping list');
		await new Promise((r) => setTimeout(r, 200));
		expect(subjects(store.root)[0]).toBe('Update shopping list');
	});

	it('syncs between two stores and reindexes pulled recipes', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'Boil @water.\n' });
		const a = storeAt(join(root.dir, 'a'), remote);
		const b = storeAt(join(root.dir, 'b'), remote);
		await a.start();
		await b.start();
		await a.save('Bread', 'Bake @flour.\n', alice);
		await a.appendData('.shopping-checked', '+ salt\n', alice, 'Check off items');
		await a.syncNow();
		await b.appendData('.shopping-checked', '+ pepper\n', alice, 'Check off items');
		const status = await b.syncNow();
		expect(status.lastError).toBeNull();
		expect(b.list().map((s) => s.path)).toEqual(['Bread', 'Soup']);
		const checked = (await b.readData('.shopping-checked')).split('\n').filter(Boolean).sort();
		expect(checked).toEqual(['+ pepper', '+ salt']);
	});

	it('reports sync errors without losing local commits', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'Boil @water.\n' });
		const store = storeAt(join(root.dir, 'a'), remote);
		await store.start();
		git(store.root, 'remote', 'set-url', 'origin', join(root.dir, 'missing.git'));
		await store.save('Bread', 'Bake @flour.\n', alice);
		const status = await store.syncNow();
		expect(status.lastError).toMatch(/git/);
		expect(store.exists('Bread')).toBe(true);
	});

	it('reads recipes that appear on disk and rejects bad paths', async () => {
		const store = storeAt(join(root.dir, 'local'), null);
		await store.start();
		writeFileSync(join(store.root, 'Manual.cook'), 'Add @salt.\n');
		expect((await store.parsed('Manual'))?.ingredients[0].name).toBe('salt');
		expect(await store.parsed('../etc/passwd')).toBeNull();
		expect(await store.parsed('Missing')).toBeNull();
		await expect(store.get('../x')).rejects.toThrow();
		await store.reindex();
		expect(store.list().map((s) => s.path)).toEqual(['Manual']);
	});
});

import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import nodePath from 'node:path';
import { afterEach, beforeEach, describe, expect, it, TestRunner, vi, type RunnerTestCase } from 'vitest';
import { LOG_FILES } from './paths';
import { RecipeStore, StoreError, type DataEdit } from './store';
import {
	alice,
	appendData,
	committer,
	directoryOf,
	failure,
	git,
	remoteWithRecipes,
	removeData,
	repositoryAt,
	repositoryOf,
	storeOn,
	temporaryDirectory,
	writeData
} from './test-helpers';

// The real functions, which a test can make fail one time.
vi.mock('node:fs/promises', { spy: true });

let root: { dir: string; cleanup: () => void };
const stores: RecipeStore[] = [];

const options = { commitDelayMs: 10_000, syncDelayMs: 10_000, syncIntervalMs: 0, appAuthor: committer, plansDir: 'Plans' };

const CHECKED_RULE = '.shopping-checked merge=union\n';
const IN_BASKET_RULE = '.shopping-in-basket merge=union\n';

function storeAt(directory: string, remote: string | null): RecipeStore {
	const store = storeOn(repositoryAt(directory, remote), options);
	stores.push(store);
	return store;
}

function pathIn(store: RecipeStore, file: string): string {
	return nodePath.join(directoryOf(store), file);
}

function fileIn(store: RecipeStore, file: string): string {
	return readFileSync(pathIn(store, file), 'utf8');
}

function subjects(directory: string): string[] {
	return git(directory, 'log', '--format=%s').trim().split('\n');
}

// Check state in this process only: a check that starts a Git process every 10 ms slows the store under test.
// The wait ends just before the test timeout, so a slow machine does not fail a correct test, and the error names the condition.
async function waitFor(isDone: () => boolean, condition: string) {
	const test = TestRunner.getCurrentTest<RunnerTestCase>();
	const until = (test.result?.startTime ?? Date.now()) + test.timeout - 250;
	while (!isDone()) {
		if (Date.now() > until) throw new Error(`Timed out waiting until ${condition}`);
		await new Promise((r) => setTimeout(r, 10));
	}
}

// A call stays in settledResults as 'incomplete' until its promise settles.
function settledCalls(spy: { mock: { settledResults: { type: string }[] } }): number {
	return spy.mock.settledResults.filter((result) => result.type !== 'incomplete').length;
}

// Makes the change, then waits for the end of the sync that the store starts on its own timer.
async function syncedAfter(store: RecipeStore, change: () => Promise<unknown>): Promise<void> {
	const sync = vi.spyOn(repositoryOf(store), 'sync');
	const before = settledCalls(sync);
	await change();
	await waitFor(() => settledCalls(sync) > before, 'the store ends a sync');
}

function quietErrors() {
	return vi.spyOn(console, 'error').mockImplementation(() => {});
}

async function stopAll(): Promise<void> {
	for (const store of stores.splice(0)) {
		try {
			await store.stop();
		} catch {
			// Some tests leave a store that cannot sync. The next test does not need it.
		}
	}
	vi.restoreAllMocks();
	root.cleanup();
}

// A test that checks several cases starts each case in a new folder.
async function nextCase(): Promise<void> {
	await stopAll();
	root = temporaryDirectory();
}

beforeEach(() => {
	root = temporaryDirectory();
});
afterEach(stopAll);

const markSalt = (tx: DataEdit) => tx.append('.shopping-in-basket', '+ picnic salt\n', 'Mark salt');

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
		const store = storeAt(nodePath.join(root.dir, 'clone'), remote);
		await store.start();
		expect(store.list().map((s) => s.path)).toEqual(['Desserts/Cakes/Brownies', 'Mains/Pasta', 'Soup']);
		expect(store.folders()).toEqual(['Desserts', 'Desserts/Cakes', 'Mains']);
		const pasta = store.list().at(1);
		expect(pasta?.title).toBe('Pasta Carbonara');
		expect(pasta?.image).toMatch(/^\/images\/Mains\/Pasta\.jpg\?v=\d+$/v);
		expect(fileIn(store, '.gitattributes')).toBe(CHECKED_RULE);
		expect(store.syncStatus()).toMatchObject({ remote: true, lastError: null, syncing: false });
		expect(store.syncStatus().lastSync).not.toBeNull();
	});

	it('creates, updates, renames and deletes recipes and photos as commits, with history', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		const summary = await store.save('Soup', '---\ntitle: Soup\n---\nBoil @water.', alice);
		expect(summary.title).toBe('Soup');
		expect(fileIn(store, 'Soup.cook')).toBe('---\ntitle: Soup\n---\nBoil @water.\n');
		await expect(store.save('Soup', 'again', alice)).rejects.toMatchObject({ status: 409 });

		await store.save('Soup', 'Boil @water{1%l}.\n', alice, { previousPath: 'Soup' });
		const soup = await store.get('Soup');
		expect(soup?.parsed.ingredients.at(0)?.quantity).not.toBeNull();

		writeFileSync(pathIn(store, 'Soup.png'), 'png');
		await store.save('Soups/Tomato Soup', 'Boil @tomatoes.\n', alice, { previousPath: 'Soup' });
		expect(store.exists('Soup')).toBe(false);
		expect(existsSync(pathIn(store, 'Soups/Tomato Soup.png'))).toBe(true);
		expect(store.list().map((s) => s.path)).toEqual(['Soups/Tomato Soup']);

		await store.save('Bread', 'Bake @flour.\n', alice);
		await expect(store.save('Bread', 'x', alice, { previousPath: 'Soups/Tomato Soup' })).rejects.toMatchObject({ status: 409 });
		await expect(store.save('X', 'x', alice, { previousPath: 'Nope' })).rejects.toMatchObject({ status: 404 });
		await expect(store.save('Nope', 'x', alice, { previousPath: 'Nope' })).rejects.toMatchObject({ status: 404 });
		expect(store.exists('Nope')).toBe(false);

		await store.delete('Soups/Tomato Soup', alice);
		expect(existsSync(pathIn(store, 'Soups/Tomato Soup.png'))).toBe(false);
		await expect(store.delete('Soups/Tomato Soup', alice)).rejects.toBeInstanceOf(StoreError);

		expect(subjects(directoryOf(store))).toEqual([
			'Delete Soups/Tomato Soup',
			'Add Bread',
			'Rename Soups/Tomato Soup',
			'Update Soup',
			'Add Soup',
			'Merge shopping check-offs from every device'
		]);
		expect(git(directoryOf(store), 'log', '-1', '--format=%an').trim()).toBe('Alice');
		expect(await store.get('Soups/Tomato Soup')).toBeNull();
		{
			await nextCase();
			const store = storeAt(nodePath.join(root.dir, 'local'), null);
			await store.start();
			await store.save('Soup', 'Boil @water{1%l}.\nAdd @salt.\nServe hot.\n', alice);
			await store.save('Soup', 'Boil @water{2%l}.\nAdd @salt.\nServe hot.\n', alice, { previousPath: 'Soup', message: 'More water' });
			const history = await store.history('Soup');
			expect(history.map((h) => h.message)).toEqual(['More water', 'Add Soup']);
			expect(await store.revision('Soup', history.at(1)?.hash ?? '')).toContain('{1%l}');
		}
		{
			await nextCase();
			const store = storeAt(nodePath.join(root.dir, 'local'), null);
			await store.start();
			await store.save('Soup', 'x', alice);
			await store.saveImage('Soup', new Uint8Array([1, 2]), 'png', alice);
			const summary = await store.saveImage('Soup', new Uint8Array([3]), 'jpg', alice);
			expect(summary.image).toMatch(/^\/images\/Soup\.jpg/v);
			expect(existsSync(pathIn(store, 'Soup.png'))).toBe(false);
			const image = await store.findImage('Soup');
			expect(image?.ext).toBe('jpg');
			await expect(store.saveImage('Nope', new Uint8Array(), 'jpg', alice)).rejects.toMatchObject({ status: 404 });
		}
	});

	it('groups data edits into one commit after the delay', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		await writeData(store, '.shopping-list', './Soup\n', alice, 'Update shopping list');
		await appendData(store, '.shopping-checked', '+ salt\n', alice, 'Check off items');
		await appendData(store, '.shopping-checked', '+ pepper\n', alice, 'Check off items');
		expect(store.syncStatus().pendingChanges).toBe(2);
		expect(await store.readData('.shopping-checked')).toBe('+ salt\n+ pepper\n');
		await store.flush();
		expect(subjects(directoryOf(store))[0]).toBe('Update shopping list; Check off items');
		expect(store.syncStatus().pendingChanges).toBe(0);

		await writeData(store, 'config/aisle.conf', '[produce]\n', alice, 'Update aisles', 'now');
		expect(subjects(directoryOf(store))[0]).toBe('Update aisles');
		expect(store.dataExists('config/aisle.conf')).toBe(true);
		await removeData(store, 'config/aisle.conf', alice, 'Remove aisles');
		expect(subjects(directoryOf(store))[0]).toBe('Remove aisles');
		expect(await store.readData('config/aisle.conf')).toBe('');
		{
			await nextCase();
			const store = storeOn(repositoryAt(nodePath.join(root.dir, 'local'), null), { ...options, commitDelayMs: 20 });
			stores.push(store);
			await store.start();
			const commit = vi.spyOn(repositoryOf(store), 'commit');
			await writeData(store, '.shopping-list', 'salt\n', alice, 'Update shopping list');
			await waitFor(() => settledCalls(commit) === 1, 'the store ends a commit');
			expect(subjects(directoryOf(store))[0]).toBe('Update shopping list');
		}
	});

	// Three cases, each with its own remote and clones, start about 180 Git processes: over 5 s on a loaded machine.
	it('syncs between two stores, reindexes pulled recipes and reports sync errors', { timeout: 20_000 }, async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'Boil @water.\n' });
		const a = storeAt(nodePath.join(root.dir, 'a'), remote);
		const b = storeAt(nodePath.join(root.dir, 'b'), remote);
		await a.start();
		await b.start();
		await a.save('Bread', 'Bake @flour.\n', alice);
		for (const file of LOG_FILES) await appendData(a, file, '+ salt\n', alice, 'Check off items');
		await a.syncNow();
		for (const file of LOG_FILES) await appendData(b, file, '+ pepper\n', alice, 'Check off items');
		const status = await b.syncNow();
		expect(status.lastError).toBeNull();
		expect(b.list().map((s) => s.path)).toEqual(['Bread', 'Soup']);
		for (const file of LOG_FILES) {
			const log = await b.readData(file);
			const lines = log
				.split('\n')
				.filter(Boolean)
				.toSorted((x, y) => x.localeCompare(y));
			expect(lines, file).toEqual(['+ pepper', '+ salt']);
		}
		{
			await nextCase();
			const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'Cook @pasta.\n' });
			const store = storeAt(nodePath.join(root.dir, 'a'), remote);
			await store.start();
			const other = storeAt(nodePath.join(root.dir, 'b'), remote);
			await other.start();
			await other.save('Soup', 'Boil @water.\n', alice);
			await other.syncNow();
			const hook = nodePath.join(remote, 'hooks', 'pre-receive');
			writeFileSync(hook, '#!/bin/sh\nexit 1\n');
			chmodSync(hook, 0o755);
			await store.save('Salad', 'Mix @lettuce.\n', alice);
			const failed = await store.syncNow();
			expect(failed.lastError).toMatch(/git push failed/v);
			expect(store.list().map((s) => s.path)).toEqual(['Pasta', 'Salad', 'Soup']);
		}
		{
			await nextCase();
			const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'Boil @water.\n' });
			const store = storeAt(nodePath.join(root.dir, 'a'), remote);
			await store.start();
			git(directoryOf(store), 'remote', 'set-url', 'origin', nodePath.join(root.dir, 'missing.git'));
			await store.save('Bread', 'Bake @flour.\n', alice);
			const status = await store.syncNow();
			expect(status.lastError).toMatch(/git/v);
			expect(store.exists('Bread')).toBe(true);
		}
	});

	it('does not reindex after a sync that pulls nothing', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'Cook @pasta.\n' });
		const store = storeAt(nodePath.join(root.dir, 'a'), remote);
		await store.start();
		writeFileSync(pathIn(store, 'Manual.cook'), 'Add @salt.\n');
		const synced = await store.syncNow();
		expect(synced.lastError).toBeNull();
		expect(store.list().map((s) => s.path)).toEqual(['Pasta']);
	});

	it('reads recipes that appear on disk and rejects bad paths', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		writeFileSync(pathIn(store, 'Manual.cook'), 'Add @salt.\n');
		const manual = await store.parsed('Manual');
		expect(manual?.ingredients.at(0)?.name).toBe('salt');
		expect(await store.parsed('../etc/passwd')).toBeNull();
		expect(await store.parsed('Missing')).toBeNull();
		await expect(store.get('../x')).rejects.toThrow();
		await store.reindex();
		expect(store.list().map((s) => s.path)).toEqual(['Manual']);
	});
});

describe('RecipeStore details', () => {
	it('says so when a saved recipe is gone before Sous can read it', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		const indexer = store as unknown as { indexFile: (path: string) => Promise<null> };
		vi.spyOn(indexer, 'indexFile').mockResolvedValue(null);
		await expect(store.save('Bread', 'x', alice)).rejects.toMatchObject({
			status: 409,
			message: 'Bread disappeared before Sous could read it'
		});
		vi.restoreAllMocks();
	});

	it('names its errors and says what went wrong', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		await store.save('Soup', 'x', alice);
		await store.save('Bread', 'x', alice);
		const error = await failure(store.save('Soup', 'x', alice));
		expect(error).toBeInstanceOf(StoreError);
		expect(error).toMatchObject({ name: 'StoreError', status: 409, message: 'A recipe called Soup already exists' });
		await expect(store.save('Bread', 'x', alice, { previousPath: 'Soup' })).rejects.toThrow('A recipe called Bread already exists');
		await expect(store.save('X', 'x', alice, { previousPath: 'Nope' })).rejects.toThrow('Nope does not exist');
		await expect(store.save('Nope', 'x', alice, { previousPath: 'Nope' })).rejects.toThrow('Nope does not exist');
		await expect(store.delete('Nope', alice)).rejects.toThrow('Nope does not exist');
		await expect(store.saveImage('Nope', new Uint8Array(), 'jpg', alice)).rejects.toThrow('Nope does not exist');
	});

	it('keeps text as written, renames into new folders, leaves a clean work tree and keeps a recipe saved during a re-index', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		await store.save('Soup', 'Boil @water.\n', alice);
		const got = await store.get('Soup');
		expect(got?.text).toBe('Boil @water.\n');
		expect(got?.summary.path).toBe('Soup');
		expect(await store.get('Missing')).toBeNull();

		await store.save('A/B/Soup', 'Boil @water.\n', alice, { previousPath: 'Soup' });
		expect(store.list().map((s) => s.path)).toEqual(['A/B/Soup']);
		expect(git(directoryOf(store), 'status', '--porcelain')).toBe('');

		await store.saveImage('A/B/Soup', new Uint8Array([1]), 'png', alice);
		await store.saveImage('A/B/Soup', new Uint8Array([2]), 'webp', alice);
		expect(git(directoryOf(store), 'status', '--porcelain')).toBe('');

		await store.save('Bread', 'Bake.', alice);
		await store.delete('Bread', alice);
		await store.delete('A/B/Soup', alice);
		expect(store.list()).toEqual([]);
		expect(git(directoryOf(store), 'status', '--porcelain')).toBe('');
		{
			await nextCase();
			const store = storeAt(nodePath.join(root.dir, 'local'), null);
			await repositoryOf(store).init();
			mkdirSync(pathIn(store, 'z'), { recursive: true });
			for (let index = 0; index < 200; index++)
				writeFileSync(nodePath.join(directoryOf(store), 'z', `r${String(index)}.cook`), `@egg{${String(index)}}\n`);
			await store.start();
			// Change the files so that the walk parses them again, as after a pull.
			for (let index = 0; index < 200; index++)
				writeFileSync(nodePath.join(directoryOf(store), 'z', `r${String(index)}.cook`), `@egg{${String(index + 1)}}\n`);
			const walking = store.reindex();
			await store.save('Soup', '@water{1%l}', alice);
			await walking;
			expect(store.list().some((s) => s.path === 'Soup')).toBe(true);
		}
	});

	it('stages the real names of upper-case photos on rename, replace and delete, and deletes data files that do not exist', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		await store.save('Soup', 'x', alice);
		writeFileSync(pathIn(store, 'Soup.PNG'), 'png');
		git(directoryOf(store), 'add', 'Soup.PNG');
		git(directoryOf(store), 'commit', '-m', 'Add photo');

		const renamed = await store.save('Stew', 'x', alice, { previousPath: 'Soup' });
		expect(renamed.image).toMatch(/^\/images\/Stew\.PNG\?v=/v);
		expect(git(directoryOf(store), 'status', '--porcelain')).toBe('');
		expect(git(directoryOf(store), 'ls-files').trim().split('\n')).toEqual(['.gitattributes', 'Stew.PNG', 'Stew.cook']);

		writeFileSync(pathIn(store, 'Stew.WEBP'), 'webp');
		rmSync(pathIn(store, 'Stew.PNG'));
		git(directoryOf(store), 'add', '-A');
		git(directoryOf(store), 'commit', '-m', 'Swap photo');
		await store.saveImage('Stew', new Uint8Array([1]), 'jpg', alice);
		expect(git(directoryOf(store), 'status', '--porcelain')).toBe('');
		expect(git(directoryOf(store), 'ls-files').trim().split('\n')).toEqual(['.gitattributes', 'Stew.cook', 'Stew.jpg']);

		rmSync(pathIn(store, 'Stew.jpg'));
		writeFileSync(pathIn(store, 'Stew.JPEG'), 'jpeg');
		git(directoryOf(store), 'add', '-A');
		git(directoryOf(store), 'commit', '-m', 'Upper-case photo');
		await store.delete('Stew', alice);
		expect(git(directoryOf(store), 'status', '--porcelain')).toBe('');
		expect(git(directoryOf(store), 'ls-files').trim()).toBe('.gitattributes');
		{
			await nextCase();
			const store = storeAt(nodePath.join(root.dir, 'local'), null);
			await store.start();
			await removeData(store, 'config/none.conf', alice, 'Remove nothing');
			expect(subjects(directoryOf(store))[0]).toBe('Merge shopping check-offs from every device');
		}
	});

	it('drops a recipe from the list when a read finds it gone', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		await store.save('Soup', 'x', alice);
		rmSync(pathIn(store, 'Soup.cook'));
		expect(await store.get('Soup')).toBeNull();
		expect(store.list()).toEqual([]);
	});

	it('does not take a folder for a photo', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		await store.save('Soup', 'x', alice);
		mkdirSync(pathIn(store, 'Soup.jpg'));
		await store.reindex();
		expect(store.list().at(0)?.image).toBeNull();
		expect(await store.findImage('Soup')).toBeNull();
	});

	it('reuses the parsed recipe while the file time stays the same', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		const file = pathIn(store, 'Soup.cook');
		writeFileSync(file, '---\ntitle: Old\n---\nx\n');
		utimesSync(file, 1_700_000_000, 1_700_000_000);
		await store.reindex();
		writeFileSync(file, '---\ntitle: New\n---\nx\n');
		utimesSync(file, 1_700_000_000, 1_700_000_000);
		await store.reindex();
		expect(store.list().at(0)?.title).toBe('Old');
		utimesSync(file, 1_700_000_001, 1_700_000_001);
		await store.reindex();
		expect(store.list().at(0)?.title).toBe('New');
	});

	it('indexes nothing when the recipe repository folder is gone', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		await store.save('Soup', 'x', alice);
		rmSync(directoryOf(store), { recursive: true });
		await store.reindex();
		expect(store.list()).toEqual([]);
	});

	it('drops recipes removed on disk, skips node_modules and finds photos with upper-case extensions', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		await store.save('Soup', 'x', alice);
		await store.save('Bread', 'x', alice);
		mkdirSync(pathIn(store, 'node_modules'));
		writeFileSync(pathIn(store, 'node_modules/Lib.cook'), 'x');
		rmSync(pathIn(store, 'Bread.cook'));
		await store.reindex();
		expect(store.list().map((s) => s.path)).toEqual(['Soup']);
		{
			await nextCase();
			const store = storeAt(nodePath.join(root.dir, 'local'), null);
			await store.start();
			await store.save('A/Soup', 'x', alice);
			writeFileSync(pathIn(store, 'A/Soup.JPG'), 'jpeg');
			expect(await store.findImage('A/Soup')).toMatchObject({
				ext: 'jpg',
				path: 'A/Soup.JPG'
			});
			await store.reindex();
			expect(store.list().at(0)?.image).toMatch(/^\/images\/A\/Soup\.JPG\?v=\d+$/v);
		}
	});

	it('does not sync without a remote', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		expect(await store.syncNow()).toMatchObject({ remote: false, lastSync: null, lastError: null, syncing: false });
	});

	it('counts the files of commits that are not pushed as pending changes, each file once', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'Boil @water.\n' });
		const store = storeAt(nodePath.join(root.dir, 'local'), remote);
		await store.start();
		expect(store.syncStatus().pendingChanges).toBe(0);
		await store.save('Bread', 'Bake @flour.', alice);
		await writeData(store, '.shopping-list', 'milk\n', alice, 'Update shopping list', 'now');
		expect(store.syncStatus().pendingChanges).toBe(2);
		await writeData(store, '.shopping-list', 'milk\neggs\n', alice, 'Update shopping list');
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 2, lastError: null });
		expect(await store.syncNow()).toMatchObject({ pendingChanges: 0, lastError: null });
		await writeData(store, '.shopping-list', 'milk\neggs\n', alice, 'Update shopping list', 'now');
		expect(store.syncStatus().pendingChanges).toBe(0);
		await store.update(
			alice,
			async (tx) => {
				await tx.write('.shopping-list', 'milk\neggs\n', 'Update shopping list');
				await tx.write('config/aisle.conf', '[produce]\n', 'Update aisles');
			},
			'now'
		);
		expect(store.syncStatus().pendingChanges).toBe(1);
	});

	it('counts every committed file as pending until the first push to an empty remote', async () => {
		const remote = nodePath.join(root.dir, 'remote.git');
		git(root.dir, 'init', '--bare', '--initial-branch', 'main', remote);
		const hook = nodePath.join(remote, 'hooks', 'pre-receive');
		writeFileSync(hook, '#!/bin/sh\nexit 1\n');
		chmodSync(hook, 0o755);
		const store = storeAt(nodePath.join(root.dir, 'local'), remote);
		await store.start();
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 1, lastError: expect.stringMatching(/git push failed/v) as string });
		await store.save('Bread', 'Bake @flour.', alice);
		expect(store.syncStatus().pendingChanges).toBe(2);
		rmSync(hook);
		expect(await store.syncNow()).toMatchObject({ pendingChanges: 0, lastError: null });
	});

	it('shows the push error when it also cannot count the unpushed changes after the failed push', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'Boil @water.\n' });
		const store = storeAt(nodePath.join(root.dir, 'local'), remote);
		await store.start();
		const hook = nodePath.join(remote, 'hooks', 'pre-receive');
		writeFileSync(hook, '#!/bin/sh\nexit 1\n');
		chmodSync(hook, 0o755);
		await store.save('Bread', 'Bake @flour.', alice);
		const errors = quietErrors();
		vi.spyOn(repositoryOf(store), 'unpushedPaths').mockRejectedValueOnce(new Error('git log failed'));
		expect(await store.syncNow()).toMatchObject({ pendingChanges: 1, lastError: expect.stringMatching(/git push failed/v) as string });
		expect(errors).toHaveBeenCalledWith('Sous could not count the changes that it did not push: git log failed');
	});

	it('marks a sync in progress', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'x\n' });
		const store = storeAt(nodePath.join(root.dir, 'a'), remote);
		await store.start();
		const running = store.syncNow();
		expect(store.syncStatus().syncing).toBe(true);
		await running;
		expect(store.syncStatus().syncing).toBe(false);
	});

	it('adds the merge rule once to a .gitattributes that ends in a new line or has spaces around the rule', async () => {
		const remote = remoteWithRecipes(root.dir, { '.gitattributes': '*.cook text\n', 'Soup.cook': 'x\n' });
		const store = storeAt(nodePath.join(root.dir, 'a'), remote);
		await store.start();
		expect(fileIn(store, '.gitattributes')).toBe(`*.cook text\n${CHECKED_RULE}`);

		const spaced = nodePath.join(root.dir, 'spaced');
		mkdirSync(spaced);
		const other = storeOn(
			repositoryAt(nodePath.join(spaced, 'clone'), remoteWithRecipes(spaced, { '.gitattributes': '  .shopping-checked merge=union \n' })),
			options
		);
		stores.push(other);
		await other.start();
		expect(fileIn(other, '.gitattributes')).toBe('  .shopping-checked merge=union \n');
	});

	it('keeps an existing .gitattributes', async () => {
		const remote = remoteWithRecipes(root.dir, { '.gitattributes': '*.cook text', 'Soup.cook': 'x\n' });
		const store = storeAt(nodePath.join(root.dir, 'a'), remote);
		await store.start();
		expect(fileIn(store, '.gitattributes')).toBe(`*.cook text\n${CHECKED_RULE}`);

		const other = storeAt(nodePath.join(root.dir, 'b'), remote);
		await store.syncNow();
		await other.start();
		expect(fileIn(other, '.gitattributes')).toBe(`*.cook text\n${CHECKED_RULE}`);
		expect(subjects(directoryOf(other)).filter((s) => s.startsWith('Merge shopping'))).toHaveLength(1);
	});

	it('adds the merge rule of the in-basket log in the commit of its first line, and not after a failed change', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		const rules = () => fileIn(store, '.gitattributes');
		const failing = store.update(alice, async (tx) => {
			await markSalt(tx);
			throw new Error('stop');
		});
		await expect(failing).rejects.toThrow('stop');
		expect(rules()).toBe(CHECKED_RULE);

		for (let count = 0; count < 2; count++) await store.update(alice, markSalt, 'now');
		expect(rules()).toBe(`${CHECKED_RULE}${IN_BASKET_RULE}`);
		const commits = git(directoryOf(store), 'log', '-2', '--reverse', '--format=%an|%s', '--name-only').trim().split(/\n+/v);
		expect(commits).toEqual(['Alice|Mark salt', '.gitattributes', '.shopping-in-basket', 'Alice|Mark salt', '.shopping-in-basket']);
	});

	it('pushes every kind of change soon after it is made', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'x\n' });
		const store = storeOn(repositoryAt(nodePath.join(root.dir, 'a'), remote), { ...options, syncDelayMs: 20 });
		stores.push(store);
		await store.start();
		const pushed = () => git(remote, 'log', '-1', '--format=%s').trim();
		await syncedAfter(store, () => store.save('Bread', 'x', alice));
		expect(pushed()).toBe('Add Bread');
		await syncedAfter(store, () => store.saveImage('Bread', new Uint8Array([1]), 'jpg', alice));
		expect(pushed()).toBe('Update photo of Bread');
		await syncedAfter(store, () => store.delete('Bread', alice));
		expect(pushed()).toBe('Delete Bread');
		await syncedAfter(store, async () => {
			await writeData(store, '.shopping-list', 'salt\n', alice, 'Update shopping list');
			await store.flush();
		});
		expect(pushed()).toBe('Update shopping list');
	});

	it('pulls on an interval and pushes pending edits when stopped', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'x\n' });
		const a = storeOn(repositoryAt(nodePath.join(root.dir, 'a'), remote), { ...options, syncIntervalMs: 20 });
		stores.push(a);
		const b = storeAt(nodePath.join(root.dir, 'b'), remote);
		await a.start();
		await b.start();
		await b.save('Bread', 'x', alice);
		await b.syncNow();
		await waitFor(() => a.exists('Bread'), 'store a has Bread');
		await waitFor(() => a.list().some((s) => s.path === 'Bread'), 'store a lists Bread');

		await writeData(b, '.shopping-list', 'salt\n', alice, 'Update shopping list');
		await b.stop();
		expect(git(remote, 'log', '-1', '--format=%s').trim()).toBe('Update shopping list');
	});
});

describe('RecipeStore data commits', () => {
	const bob = { name: 'Bob', email: 'bob@test' };

	afterEach(() => vi.restoreAllMocks());

	it('keeps a batch or a change committed now pending when its commit fails', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		const errors = quietErrors();
		const commit = vi.spyOn(repositoryOf(store), 'commit').mockRejectedValueOnce(new Error('disk full'));
		await writeData(store, '.shopping-list', 'milk\n', alice, 'Update shopping list');
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 1, lastError: null });
		await expect(store.flush()).rejects.toThrow('disk full');
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 1, lastError: 'Sous could not commit .shopping-list: disk full' });
		expect(errors).toHaveBeenCalledWith('Sous could not commit .shopping-list: disk full');
		await store.flush();
		expect(commit).toHaveBeenCalledTimes(2);
		expect(commit).toHaveBeenLastCalledWith('Update shopping list', alice, ['.shopping-list']);
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 0, lastError: null });
		expect(subjects(directoryOf(store))[0]).toBe('Update shopping list');
		await store.flush();
		expect(commit).toHaveBeenCalledTimes(2);
		{
			await nextCase();
			const store = storeAt(nodePath.join(root.dir, 'local'), null);
			await store.start();
			quietErrors();
			vi.spyOn(repositoryOf(store), 'commit').mockRejectedValueOnce(new Error('disk full'));
			await writeData(store, 'config/aisle.conf', '[produce]\n', alice, 'Update aisles', 'now');
			expect(await store.readData('config/aisle.conf')).toBe('[produce]\n');
			expect(store.syncStatus()).toMatchObject({ pendingChanges: 1, lastError: 'Sous could not commit config/aisle.conf: disk full' });
			await store.flush();
			expect(subjects(directoryOf(store))[0]).toBe('Update aisles');
		}
	});

	it.each([
		{ change: (store: RecipeStore) => store.save('Bread', 'Bake @flour.', alice), message: 'Add Bread', files: 'Bread.cook' },
		{ change: (store: RecipeStore) => store.delete('Soup', alice), message: 'Delete Soup', files: 'Soup.cook, Soup.png' },
		{
			change: (store: RecipeStore) => store.saveImage('Soup', new Uint8Array([1]), 'jpg', alice),
			message: 'Update photo of Soup',
			files: 'Soup.jpg, Soup.png'
		}
	])('keeps the change pending when the commit of $message fails, and syncs it later', async ({ change, message, files }) => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'Boil @water.\n', 'Soup.png': 'png' });
		const store = storeAt(nodePath.join(root.dir, 'local'), remote);
		await store.start();
		quietErrors();
		const run = repositoryOf(store).run.bind(repositoryOf(store));
		let hasFailed = false;
		vi.spyOn(repositoryOf(store), 'run').mockImplementation(async (arguments_, ...rest) => {
			if (hasFailed || arguments_[0] !== 'commit') return run(arguments_, ...rest);
			hasFailed = true;
			throw new Error('disk full');
		});
		await change(store);
		expect(store.syncStatus()).toMatchObject({
			pendingChanges: files.split(', ').length,
			lastError: `Sous could not commit ${files}: disk full`
		});
		await store.save('Pie', 'Bake @apples.', bob);
		expect(await store.syncNow()).toMatchObject({ pendingChanges: 0, lastError: null });
		expect(git(remote, 'log', '-2', '--format=%an|%s').trim().split('\n')).toEqual(['Bob|Add Pie', `Alice|${message}`]);
	});

	it('commits the edits that a crashed store left, and leaves other files as they are', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'Boil @water.\n', '.shopping-list': 'salt\n' });
		const directory = nodePath.join(root.dir, 'local');
		// Not in `stores`: the test drops this store, as a crash does, before its commit delay ends.
		const crashed = storeOn(repositoryAt(directory, remote), { ...options, commitDelayMs: 3_600_000 });
		await crashed.start();
		await crashed.update(alice, async (tx) => {
			await tx.write('Plans/2026-W52.menu', '== Monday ==\n- @Soup\n', 'Plan Soup');
			await tx.write('config/aisle.conf', '[produce]\n', 'Update aisles');
			await tx.write('config/pantry.conf', '[pantry]\n', 'Update pantry');
			await tx.write('config/sous.toml', 'pantry_subtraction = "subtract"\n', 'Update settings');
			await tx.write('config/product-matches.toml', '[albert-heijn]\n', 'Match salt');
			await tx.append('.shopping-checked', '+ salt\n', 'Check off salt');
			await tx.append('.shopping-in-basket', '+ albert-heijn salt\n', 'Mark salt');
			await tx.remove('.shopping-list', 'Clear shopping list');
		});
		writeFileSync(nodePath.join(directory, '.gitattributes'), `${CHECKED_RULE}${IN_BASKET_RULE}*.menu text\n`);
		git(directory, 'add', 'config/sous.toml');
		const store = storeAt(directory, remote);
		await store.start();
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 0, lastError: null });
		expect(git(remote, 'log', '-1', '--format=%an|%s', '--name-only').trim().split('\n')).toEqual([
			'Sous|Commit the changes that Sous did not commit before it stopped',
			'',
			'.gitattributes',
			'.shopping-checked',
			'.shopping-in-basket',
			'.shopping-list',
			'Plans/2026-W52.menu',
			'config/aisle.conf',
			'config/pantry.conf',
			'config/product-matches.toml',
			'config/sous.toml'
		]);
		expect(git(directory, 'status', '--porcelain')).toBe('');
		{
			await nextCase();
			const directory = nodePath.join(root.dir, 'local');
			await storeAt(directory, null).start();
			writeFileSync(nodePath.join(directory, 'Soup.cook'), 'Boil @water.\n');
			git(directory, 'add', 'Soup.cook');
			writeFileSync(nodePath.join(directory, 'Bread.cook'), 'Bake @flour.\n');
			for (const file of ['Bread.JPG', 'notes.txt', 'scan.png', '.Draft.cook']) writeFileSync(nodePath.join(directory, file), 'x');
			mkdirSync(nodePath.join(directory, '.drafts'));
			writeFileSync(nodePath.join(directory, '.drafts/Pie.cook'), 'x');
			await storeAt(directory, null).start();
			expect(git(directory, 'log', '-1', '--format=%an|%s', '--name-only').trim().split('\n')).toEqual([
				'Sous|Commit the changes that Sous did not commit before it stopped',
				'',
				'Bread.JPG',
				'Bread.cook',
				'Soup.cook'
			]);
			const others = '?? .Draft.cook\n?? .drafts/\n';
			expect(git(directory, 'status', '--porcelain')).toBe(`${others}?? notes.txt\n?? scan.png\n`);

			writeFileSync(nodePath.join(directory, '.shopping-list'), 'milk\n');
			for (const folder of ['Menus', 'Plans', 'Menus/Old']) {
				mkdirSync(nodePath.join(directory, folder), { recursive: true });
				writeFileSync(nodePath.join(directory, folder, '2026-W01.menu'), '== Monday ==\n');
			}
			const store = storeOn(repositoryAt(directory, null), { ...options, plansDir: 'Menus/' });
			stores.push(store);
			await store.start();
			expect(git(directory, 'log', '-1', '--format=%an|%s', '--name-only').trim().split('\n')).toEqual([
				'Sous|Commit the changes that Sous did not commit before it stopped',
				'',
				'.shopping-list',
				'Menus/2026-W01.menu'
			]);
			expect(git(directory, 'status', '--porcelain', '--untracked-files=all')).toBe(
				'?? .Draft.cook\n?? .drafts/Pie.cook\n?? Menus/Old/2026-W01.menu\n?? Plans/2026-W01.menu\n?? notes.txt\n?? scan.png\n'
			);
			expect(store.syncStatus().pendingChanges).toBe(0);
			git(directory, 'add', 'notes.txt');
			await storeAt(directory, null).start();
			expect(git(directory, 'status', '--porcelain', 'notes.txt')).toBe('A  notes.txt\n');
		}
	});

	it('syncs after a crash left a changed and a deleted recipe, and tries a failed commit of them again', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'x\n', 'Pie.cook': 'x\n', 'Pie.jpg': 'x' });
		const directory = nodePath.join(root.dir, 'local');
		await storeAt(directory, remote).start();
		const other = storeAt(nodePath.join(root.dir, 'other'), remote);
		await other.start();
		await other.save('Bread', 'x', bob);
		await other.syncNow();
		writeFileSync(nodePath.join(directory, 'Soup.cook'), 'Boil @water.\n');
		for (const file of ['Pie.cook', 'Pie.jpg']) rmSync(nodePath.join(directory, file));
		const store = storeAt(directory, remote);
		await store.start();
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 0, lastError: null });
		expect(store.exists('Bread')).toBe(true);
		expect(git(remote, 'log', '-1', '--format=%an', '--name-only').trim().split('\n')).toEqual([
			'Sous',
			'',
			'Pie.cook',
			'Pie.jpg',
			'Soup.cook'
		]);

		writeFileSync(nodePath.join(directory, 'Soup.cook'), 'Boil @milk.\n');
		quietErrors();
		const local = storeOn(repositoryAt(directory, null), { ...options, commitDelayMs: 20 });
		stores.push(local);
		vi.spyOn(repositoryOf(local), 'commit').mockRejectedValueOnce(new Error('disk full'));
		await local.start();
		expect(local.syncStatus()).toMatchObject({ pendingChanges: 1, lastError: 'Sous could not commit Soup.cook: disk full' });
		await waitFor(() => local.syncStatus().lastError === null, 'the store commits the recipe');
	});

	it('tries a failed timer commit again', async () => {
		const store = storeOn(repositoryAt(nodePath.join(root.dir, 'local'), null), { ...options, commitDelayMs: 20 });
		stores.push(store);
		await store.start();
		quietErrors();
		const real = repositoryOf(store).commit.bind(repositoryOf(store));
		let release!: () => void;
		const gate = new Promise<void>((resolve) => (release = resolve));
		const commit = vi
			.spyOn(repositoryOf(store), 'commit')
			.mockRejectedValueOnce(new Error('disk full'))
			.mockImplementationOnce(async (...arguments_) => {
				await gate;
				return real(...arguments_);
			});
		await writeData(store, '.shopping-list', 'milk\n', alice, 'Update shopping list');
		await waitFor(() => commit.mock.calls.length === 2, 'the store starts a second commit');
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 1, lastError: 'Sous could not commit .shopping-list: disk full' });
		release();
		await waitFor(() => store.syncStatus().pendingChanges === 0, 'the store has no pending change');
		expect(store.syncStatus().lastError).toBeNull();
		expect(subjects(directoryOf(store))[0]).toBe('Update shopping list');
		expect(commit).toHaveBeenCalledTimes(2);
	});

	it('refuses the change of the next person while the earlier commit fails', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		quietErrors();
		await writeData(store, '.shopping-list', 'milk\n', alice, 'Add milk');
		vi.spyOn(repositoryOf(store), 'commit').mockRejectedValueOnce(new Error('disk full'));
		const error = await failure(writeData(store, '.shopping-list', 'bread\n', bob, 'Add bread'));
		expect(error).toBeInstanceOf(StoreError);
		expect(error).toMatchObject({
			status: 503,
			message: 'Sous could not commit the earlier changes by Alice, so it did not make this change. disk full'
		});
		expect(await store.readData('.shopping-list')).toBe('milk\n');
		expect(store.syncStatus().pendingChanges).toBe(1);
		await writeData(store, '.shopping-list', 'bread\n', bob, 'Add bread');
		await store.flush();
		expect(git(directoryOf(store), 'log', '-2', '--format=%an|%s').trim().split('\n')).toEqual(['Bob|Add bread', 'Alice|Add milk']);
	});

	it('puts every touched file back when an update fails, and returns the result of an update that changes nothing', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		await writeData(store, '.shopping-list', 'milk\n', alice, 'Add milk');
		await appendData(store, '.shopping-checked', '+ milk\n', alice, 'Check off milk');
		await store.flush();
		const failed = store.update(alice, async (tx) => {
			await tx.write('.shopping-list', 'bread\n', 'Add bread');
			await tx.append('.shopping-list', 'eggs\n', 'Add eggs');
			await tx.write('Plans/new.menu', 'x', 'Plan');
			await tx.remove('.shopping-checked', 'Clear');
			expect(await tx.read('.shopping-list')).toBe('bread\neggs\n');
			expect(tx.exists('Plans/new.menu')).toBe(true);
			throw new StoreError('No', 409);
		});
		await expect(failed).rejects.toThrow('No');
		expect(await store.readData('.shopping-list')).toBe('milk\n');
		expect(await store.readData('.shopping-checked')).toBe('+ milk\n');
		expect(store.dataExists('Plans/new.menu')).toBe(false);
		expect(store.syncStatus().pendingChanges).toBe(0);
		expect(git(directoryOf(store), 'status', '--porcelain')).toBe('');
		{
			await nextCase();
			const store = storeAt(nodePath.join(root.dir, 'local'), null);
			await store.start();
			const commit = vi.spyOn(repositoryOf(store), 'commit');
			expect(await store.update(alice, async (tx) => tx.read('.shopping-list'), 'now')).toBe('');
			expect(commit).not.toHaveBeenCalled();
			expect(store.syncStatus().pendingChanges).toBe(0);
		}
	});

	it('logs a file it cannot put back', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		const errors = quietErrors();
		await writeData(store, '.shopping-list', 'milk\n', alice, 'Add milk');
		const failed = store.update(alice, async (tx) => {
			await tx.write('.shopping-list', 'bread\n', 'Add bread');
			rmSync(pathIn(store, '.shopping-list'));
			mkdirSync(pathIn(store, '.shopping-list'));
			throw new Error('boom');
		});
		await expect(failed).rejects.toThrow('boom');
		expect(errors).toHaveBeenCalledWith(
			'Sous could not restore .shopping-list after a failed change:',
			expect.objectContaining({ code: 'EISDIR' })
		);
		const problem = 'Sous could not put back .shopping-list after a failed change';
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 1, lastError: problem });
		await expect(store.flush()).resolves.toBeUndefined();
	});

	it('pushes a change committed now at once, and commits a later change after the delay', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'x\n' });
		const store = storeOn(repositoryAt(nodePath.join(root.dir, 'a'), remote), { ...options, syncDelayMs: 20, commitDelayMs: 20 });
		stores.push(store);
		await store.start();
		await syncedAfter(store, () => writeData(store, 'config/aisle.conf', '[produce]\n', alice, 'Update aisles', 'now'));
		expect(git(remote, 'log', '-1', '--format=%s').trim()).toBe('Update aisles');
		await syncedAfter(store, () => store.update(alice, (tx) => tx.write('.shopping-list', 'milk\n', 'Add milk')));
		expect(git(remote, 'log', '-1', '--format=%s').trim()).toBe('Add milk');
		{
			await nextCase();
			const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'x\n' });
			const store = storeAt(nodePath.join(root.dir, 'a'), remote);
			await store.start();
			quietErrors();
			vi.spyOn(repositoryOf(store), 'commit').mockRejectedValueOnce(new Error('disk full'));
			const sync = vi.spyOn(repositoryOf(store), 'sync');
			await writeData(store, '.shopping-list', 'milk\n', alice, 'Update shopping list');
			expect(await store.syncNow()).toMatchObject({ pendingChanges: 1, lastError: 'Sous could not commit .shopping-list: disk full' });
			expect(sync).not.toHaveBeenCalled();
			expect(await store.syncNow()).toMatchObject({ pendingChanges: 0, lastError: null });
			expect(git(remote, 'log', '-1', '--format=%s').trim()).toBe('Update shopping list');
		}
		{
			await nextCase();
			const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'x\n' });
			const store = storeOn(repositoryAt(nodePath.join(root.dir, 'a'), remote), { ...options, syncDelayMs: 20 });
			stores.push(store);
			await store.start();
			await syncedAfter(store, () => writeData(store, 'config/aisle.conf', '[produce]\n', alice, 'Update aisles', 'now'));
			expect(git(remote, 'log', '-1', '--format=%s').trim()).toBe('Update aisles');
		}
	});

	it('gives a person with the same name but another email their own commit, and the reverse', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		await writeData(store, '.shopping-list', 'milk\n', alice, 'Add milk');
		await writeData(store, '.shopping-list', 'eggs\n', { name: 'Alice', email: 'other@test' }, 'Add eggs');
		await writeData(store, '.shopping-list', 'bread\n', { name: 'Alicia', email: 'other@test' }, 'Add bread');
		await store.flush();
		expect(git(directoryOf(store), 'log', '-3', '--format=%an <%ae>|%s').trim().split('\n')).toEqual([
			'Alicia <other@test>|Add bread',
			'Alice <other@test>|Add eggs',
			'Alice <alice@test>|Add milk'
		]);
	});

	it('names every file of a batch it could not commit', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		quietErrors();
		vi.spyOn(repositoryOf(store), 'commit').mockRejectedValueOnce(new Error('disk full'));
		await store.update(alice, async (tx) => {
			await tx.write('.shopping-list', 'milk\n', 'Add milk');
			await tx.write('config/aisle.conf', '[dairy]\nmilk\n', 'Put milk in dairy');
		});
		await expect(store.flush()).rejects.toThrow('disk full');
		expect(store.syncStatus().lastError).toBe('Sous could not commit .shopping-list, config/aisle.conf: disk full');
	});

	it('puts back a file that a failed update removed without an error', async () => {
		const store = storeAt(nodePath.join(root.dir, 'local'), null);
		await store.start();
		const errors = quietErrors();
		const failed = store.update(alice, async (tx) => {
			await tx.write('config/new.conf', 'x', 'Add');
			await tx.remove('config/new.conf', 'Remove');
			await tx.remove('config/none.conf', 'Remove');
			throw new Error('boom');
		});
		await expect(failed).rejects.toThrow('boom');
		expect(errors).not.toHaveBeenCalled();
		expect(store.dataExists('config/new.conf')).toBe(false);
	});

	it.each([
		{
			change: (store: RecipeStore) => writeData(store, 'config/aisle.conf', '[produce]\n', alice, 'Update aisles', 'now'),
			message: 'Update aisles'
		},
		{ change: (store: RecipeStore) => store.save('Bread', 'Bake @flour.', alice), message: 'Add Bread' }
	])('tries a failed commit of a change that must be committed now ($message) again after the delay', async ({ change, message }) => {
		const store = storeOn(repositoryAt(nodePath.join(root.dir, 'local'), null), { ...options, commitDelayMs: 20 });
		stores.push(store);
		await store.start();
		quietErrors();
		vi.spyOn(repositoryOf(store), 'commit').mockRejectedValueOnce(new Error('disk full'));
		await change(store);
		expect(store.syncStatus().pendingChanges).toBe(1);
		await waitFor(() => store.syncStatus().pendingChanges === 0, 'the store has no pending change');
		expect(subjects(directoryOf(store))[0]).toBe(message);
	});

	it('waits for a quiet moment before it commits grouped edits, one commit for each person', async () => {
		const store = storeOn(repositoryAt(nodePath.join(root.dir, 'local'), null), { ...options, commitDelayMs: 400 });
		stores.push(store);
		await store.start();
		const commit = vi.spyOn(repositoryOf(store), 'commit');
		await writeData(store, '.shopping-list', 'milk\n', alice, 'Add milk');
		await new Promise((r) => setTimeout(r, 200));
		await writeData(store, '.shopping-list', 'eggs\n', alice, 'Add eggs');
		await new Promise((r) => setTimeout(r, 300));
		expect(commit).not.toHaveBeenCalled();
		await waitFor(() => settledCalls(commit) === 1, 'the store ends a commit');
		expect(subjects(directoryOf(store))[0]).toBe('Add milk; Add eggs');
		expect(commit).toHaveBeenCalledTimes(1);
		{
			await nextCase();
			const store = storeAt(nodePath.join(root.dir, 'local'), null);
			await store.start();
			await writeData(store, '.shopping-list', 'milk\n', alice, 'Add milk');
			await appendData(store, '.shopping-list', 'eggs\n', alice, 'Add eggs');
			await writeData(store, 'config/aisle.conf', '[dairy]\nmilk\n', bob, 'Put milk in dairy');
			await appendData(store, '.shopping-list', 'bread\n', bob, 'Add bread');
			await store.flush();
			expect(git(directoryOf(store), 'log', '-2', '--format=%an|%s').trim().split('\n')).toEqual([
				'Bob|Put milk in dairy; Add bread',
				'Alice|Add milk; Add eggs'
			]);
			expect(git(directoryOf(store), 'show', 'HEAD~1:.shopping-list')).toBe('milk\neggs\n');
			expect(git(directoryOf(store), 'show', '--name-only', '--format=', 'HEAD~1').trim()).toBe('.shopping-list');
			expect(git(directoryOf(store), 'show', 'HEAD:.shopping-list')).toBe('milk\neggs\nbread\n');
		}
	});

	it('syncs once after changes close together', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'x\n' });
		const store = storeOn(repositoryAt(nodePath.join(root.dir, 'a'), remote), { ...options, syncDelayMs: 1500 });
		stores.push(store);
		await store.start();
		const sync = vi.spyOn(repositoryOf(store), 'sync');
		await store.save('Bread', 'x', alice);
		await store.save('Cake', 'x', alice);
		await waitFor(() => sync.mock.calls.length === 1, 'the store starts a sync');
		await new Promise((r) => setTimeout(r, 300));
		expect(sync).toHaveBeenCalledTimes(1);
	});

	it('does not sync again when the timer of a manual flush ends', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'x\n' });
		const store = storeOn(repositoryAt(nodePath.join(root.dir, 'a'), remote), { ...options, syncDelayMs: 10, commitDelayMs: 100 });
		stores.push(store);
		await store.start();
		const sync = vi.spyOn(repositoryOf(store), 'sync');
		await writeData(store, '.shopping-list', 'milk\n', alice, 'Add milk');
		await store.flush();
		await waitFor(() => sync.mock.calls.length === 1, 'the store starts a sync');
		await new Promise((r) => setTimeout(r, 250));
		expect(sync).toHaveBeenCalledTimes(1);
	});

	it('neither commits nor syncs after an update that changes nothing', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'x\n' });
		const store = storeOn(repositoryAt(nodePath.join(root.dir, 'a'), remote), { ...options, syncDelayMs: 10, commitDelayMs: 10 });
		stores.push(store);
		await store.start();
		const sync = vi.spyOn(repositoryOf(store), 'sync');
		await store.update(alice, async (tx) => tx.read('.shopping-list'));
		await store.update(alice, async (tx) => tx.read('.shopping-list'), 'now');
		await new Promise((r) => setTimeout(r, 150));
		expect(sync).not.toHaveBeenCalled();
	});

	it('stops every timer when stopped', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'x\n' });
		const store = storeOn(repositoryAt(nodePath.join(root.dir, 'a'), remote), { ...options, syncDelayMs: 20, syncIntervalMs: 20 });
		await store.start();
		await writeData(store, '.shopping-list', 'milk\n', alice, 'Add milk');
		const sync = vi.spyOn(repositoryOf(store), 'sync');
		await store.stop();
		expect(sync).toHaveBeenCalledTimes(1);
		await new Promise((r) => setTimeout(r, 150));
		expect(sync).toHaveBeenCalledTimes(1);
	});
});

function failCommits(store: RecipeStore, count: number): void {
	quietErrors();
	const commit = vi.spyOn(repositoryOf(store), 'commit');
	for (let index = 0; index < count; index++) commit.mockRejectedValueOnce(new Error('disk full'));
}

const failHalfway: typeof writeFile = async (file) => {
	writeFileSync(file as string, 'ha');
	throw new Error('no space');
};
function failRemove(): void {
	vi.mocked(rm).mockRejectedValueOnce(new Error('no space'));
}

const problemOf = (file: string) => `Sous could not put back ${file} after a failed change`;

async function breakFile(store: RecipeStore, directory: string, file: string, content = 'x'): Promise<void> {
	quietErrors();
	const failed = store.update(alice, async (tx) => {
		await tx.write(file, content, 'Change');
		vi.mocked(writeFile).mockRejectedValueOnce(new Error('no space'));
		throw new Error('stop');
	});
	await expect(failed).rejects.toThrow('stop');
	expect(readFileSync(nodePath.join(directory, file), 'utf8')).toBe(content);
}

describe('RecipeStore change path', () => {
	const files = {
		'Soup.cook': '---\ntitle: Old soup\n---\nBoil @water.\n',
		'Soup.jpg': 'old photo',
		'Soup.png': 'leftover',
		'Broth.jpg': 'leftover',
		'.shopping-list': 'milk\n'
	};
	const bob = { name: 'Bob', email: 'bob@test' };

	async function storeWithFiles(): Promise<{ store: RecipeStore; directory: string }> {
		const directory = nodePath.join(root.dir, 'local');
		mkdirSync(directory);
		for (const [file, content] of Object.entries(files)) writeFileSync(nodePath.join(directory, file), content);
		git(directory, 'init', '--initial-branch', 'main');
		git(directory, 'add', '.');
		git(directory, 'commit', '-m', 'Seed');
		const store = storeAt(directory, null);
		await store.start();
		return { store, directory };
	}

	function contents(directory: string): Record<string, string> {
		const names = readdirSync(directory).filter((name) => Object.hasOwn(files, name) || name.endsWith('.cook'));
		return Object.fromEntries(names.map((name) => [name, readFileSync(nodePath.join(directory, name), 'utf8')]));
	}

	it.each([
		{
			name: 'a rename that cannot write the new recipe',
			fail: () => vi.mocked(writeFile).mockImplementationOnce(failHalfway),
			change: (store: RecipeStore) => store.save('Broth', 'Boil @bones.', alice, { previousPath: 'Soup' })
		},
		{
			name: 'a rename that cannot remove the old recipe, after its photo replaced a leftover photo',
			fail: failRemove,
			change: (store: RecipeStore) => store.save('Broth', 'Boil @bones.', alice, { previousPath: 'Soup' })
		},
		{
			name: 'a save',
			fail: () => vi.mocked(writeFile).mockImplementationOnce(failHalfway),
			change: (store: RecipeStore) => store.save('Soup', 'Boil @bones.', alice, { previousPath: 'Soup' })
		},
		{
			name: 'a photo that replaces a leftover photo',
			fail: failRemove,
			change: (store: RecipeStore) => store.saveImage('Soup', new Uint8Array([1]), 'png', alice)
		},
		{
			name: 'a delete that cannot remove the photo',
			fail: () => {
				return vi.mocked(rm).mockImplementationOnce(async (file) => {
					rmSync(file);
					failRemove();
				});
			},
			change: (store: RecipeStore) => store.delete('Soup', alice)
		}
	])('puts every file and the index back after $name fails', async ({ fail, change }) => {
		const { store, directory } = await storeWithFiles();
		fail();
		await expect(change(store)).rejects.toThrow('no space');
		expect(contents(directory)).toEqual(files);
		expect(store.list().map(({ path, title }) => [path, title])).toEqual([['Soup', 'Old soup']]);
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 0, lastError: null });
		expect(git(directory, 'status', '--porcelain')).toBe('');
		const indexed = store.list();
		await store.reindex();
		expect(store.list()).toEqual(indexed);
	});

	it('leaves a file alone that the failed change did not damage, and replaces a photo of the same format', async () => {
		const { store, directory } = await storeWithFiles();
		const file = nodePath.join(directory, '.shopping-list');
		utimesSync(file, 1_700_000_000, 1_700_000_000);
		vi.mocked(writeFile).mockRejectedValueOnce(new Error('no space'));
		await expect(writeData(store, '.shopping-list', 'eggs\n', alice, 'Add eggs')).rejects.toThrow('no space');
		expect(statSync(file).mtimeMs).toBe(1_700_000_000_000);
		await store.saveImage('Soup', new Uint8Array([49]), 'jpg', alice);
		expect(contents(directory)).toMatchObject({ 'Soup.jpg': '1', 'Soup.png': 'leftover' });
	});

	it('keeps the messages of a failed recipe commit, and the grouped data changes out of it', async () => {
		const { store, directory } = await storeWithFiles();
		await writeData(store, '.shopping-list', 'eggs\n', alice, 'Add eggs');
		failCommits(store, 2);
		await store.save('Bread', 'Bake.', alice);
		await store.save('Pie', 'Bake.', alice);
		expect(store.syncStatus()).toMatchObject({
			pendingChanges: 3,
			lastError: 'Sous could not commit Bread.cook: disk full; Sous could not commit Pie.cook: disk full'
		});
		await store.save('Bread', 'Bake @flour.', alice, { previousPath: 'Bread' });
		expect(git(directory, 'log', '-1', '--format=%an|%s', '--name-only').trim()).toBe('Alice|Add Bread; Update Bread\n\nBread.cook');
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 2, lastError: 'Sous could not commit Pie.cook: disk full' });

		// One commit fails again. Sous still makes the other one.
		failCommits(store, 1);
		await writeData(store, '.shopping-list', 'bread\n', alice, 'Add bread');
		await expect(store.flush()).rejects.toThrow('disk full');
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 1, lastError: 'Sous could not commit Pie.cook: disk full' });
		await store.save('Cake', 'Bake.', bob);
		expect(git(directory, 'log', '-3', '--format=%an|%s').trim().split('\n')).toEqual([
			'Bob|Add Cake',
			'Alice|Add Pie',
			'Alice|Add eggs; Add bread'
		]);
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 0, lastError: null });
	});

	it('reads a recipe again when a read during the failed change saw the same file time', async () => {
		const { store, directory } = await storeWithFiles();
		const file = nodePath.join(directory, 'Soup.cook');
		vi.mocked(writeFile).mockImplementationOnce(async () => {
			writeFileSync(file, 'half');
			utimesSync(file, 1_700_000_000, 1_700_000_000);
			await store.get('Soup');
			throw new Error('no space');
		});
		vi.mocked(writeFile).mockImplementationOnce(async (_file, content) => {
			writeFileSync(file, content as Buffer);
			utimesSync(file, 1_700_000_000, 1_700_000_000);
		});
		await expect(store.save('Soup', 'x', alice, { previousPath: 'Soup' })).rejects.toThrow('no space');
		expect(store.list().map(({ title }) => title)).toEqual(['Old soup']);
	});

	it('gives each recipe and photo change its own commit, and commits the failed ones with a data change that commits now', async () => {
		const { store, directory } = await storeWithFiles();
		const subjectsAndFiles = (count: number) => {
			return git(directory, 'log', `-${String(count)}`, '--format=%s', '--name-only', '--no-renames')
				.trim()
				.split(/\n+/v);
		};
		await writeData(store, '.shopping-list', 'eggs\n', alice, 'Add eggs');
		await store.saveImage('Soup', new Uint8Array([1]), 'jpg', alice);
		expect(subjectsAndFiles(1)).toEqual(['Update photo of Soup', 'Soup.jpg']);
		failCommits(store, 1);
		await store.save('Stew', 'Boil.', alice, { previousPath: 'Soup' });
		await store.save('Stew', 'Boil @bones.', alice, { previousPath: 'Stew' });
		expect(subjectsAndFiles(1)).toEqual(['Rename Stew; Update Stew', 'Soup.cook', 'Soup.jpg', 'Stew.cook', 'Stew.jpg']);
		failCommits(store, 1);
		await store.save('Pie', 'Bake.', alice);
		await store.delete('Stew', alice);
		expect(subjectsAndFiles(1)).toEqual(['Delete Stew', 'Stew.cook', 'Stew.jpg']);
		await writeData(store, 'config/aisle.conf', '[dairy]\n', alice, 'Update aisles', 'now');
		expect(subjectsAndFiles(2)).toEqual(['Add eggs; Update aisles', '.shopping-list', 'config/aisle.conf', 'Add Pie', 'Pie.cook']);
		expect(store.syncStatus()).toMatchObject({ pendingChanges: 0, lastError: null });
	});

	it('keeps the commit of the files that a crash left apart from a later data change', async () => {
		const directory = nodePath.join(root.dir, 'local');
		await storeAt(directory, null).start();
		writeFileSync(nodePath.join(directory, 'Soup.cook'), 'x');
		const store = storeAt(directory, null);
		failCommits(store, 1);
		await store.start();
		await writeData(store, '.shopping-list', 'milk\n', committer, 'Add milk');
		await store.flush();
		expect(subjects(directory).slice(0, 2)).toEqual(['Add milk', 'Commit the changes that Sous did not commit before it stopped']);
	});

	it('keeps the error of a failed grouped commit until a commit works, also after a new edit', async () => {
		const { store } = await storeWithFiles();
		failCommits(store, 1);
		await writeData(store, '.shopping-list', 'eggs\n', alice, 'Add eggs', 'now');
		await writeData(store, 'config/aisle.conf', '[dairy]\n', alice, 'Update aisles');
		expect(store.syncStatus().lastError).toBe('Sous could not commit .shopping-list: disk full');
	});

	it('names a file that it could not put back, next to a failed commit, until the file is correct again', async () => {
		const { store, directory } = await storeWithFiles();
		await breakFile(store, directory, '.shopping-list');
		// A second failure keeps the first content as the correct one.
		await breakFile(store, directory, '.shopping-list', 'y');
		failCommits(store, 1);
		await store.save('Bread', 'Bake.', alice);
		const commitProblem = 'Sous could not commit Bread.cook: disk full';
		expect(store.syncStatus().lastError).toBe(`${problemOf('.shopping-list')}; ${commitProblem}`);
		await store.flush();
		await writeData(store, '.shopping-list', 'x\neggs\n', alice, 'Add eggs');
		expect(store.syncStatus().lastError).toBe(problemOf('.shopping-list'));

		writeFileSync(nodePath.join(directory, '.shopping-list'), 'milk\n');
		await writeData(store, '.shopping-list', 'milk\neggs\n', alice, 'Add eggs');
		expect(store.syncStatus().lastError).toBeNull();
	});

	it('forgets a recipe that it could not put back when a user saves the recipe again', async () => {
		const { store, directory } = await storeWithFiles();
		await breakFile(store, directory, 'Soup.cook');
		await breakFile(store, directory, '.shopping-list');
		expect(store.syncStatus().lastError).toBe(problemOf('Soup.cook, .shopping-list'));
		await store.save('Soup', 'Boil @bones.', alice, { previousPath: 'Soup' });
		expect(store.syncStatus().lastError).toBe(problemOf('.shopping-list'));
	});

	it('names a new file that it could not remove, until the file is gone', async () => {
		const { store, directory } = await storeWithFiles();
		quietErrors();
		const failed = store.update(alice, async (tx) => {
			await tx.write('config/aisle.conf', 'x', 'Change');
			failRemove();
			throw new Error('stop');
		});
		await expect(failed).rejects.toThrow('stop');
		expect(store.syncStatus().lastError).toBe(problemOf('config/aisle.conf'));
		rmSync(nodePath.join(directory, 'config/aisle.conf'));
		expect(store.syncStatus().lastError).toBeNull();
	});

	it('gives an error for a file that it cannot read, and does not write over it', async () => {
		const { store, directory } = await storeWithFiles();
		mkdirSync(nodePath.join(directory, 'Pie.cook'));
		mkdirSync(nodePath.join(directory, 'config/aisle.conf'), { recursive: true });
		const reason = 'cannot be read: EISDIR: illegal operation on a directory, read';
		await expect(store.get('Pie')).rejects.toMatchObject({
			name: 'StoreError',
			status: 500,
			message: `Pie.cook ${reason}`,
			cause: { code: 'EISDIR' }
		});
		await expect(removeData(store, 'config/aisle.conf', alice, 'Remove')).rejects.toThrow(`config/aisle.conf ${reason}`);
		expect(await store.readData('config/pantry.conf')).toBe('');
		expect(await store.dataFileNames('Plans')).toEqual([]);
	});

	it.each([
		{ name: 'a save', change: (store: RecipeStore) => store.save('Bread', 'x', alice) },
		{ name: 'an update', change: (store: RecipeStore) => writeData(store, '.shopping-list', 'x', alice, 'Change') },
		{ name: 'a flush', change: (store: RecipeStore) => store.flush() }
	])('refuses $name inside the edit of a change at once', async ({ change }) => {
		const { store, directory } = await storeWithFiles();
		const nested = store.update(alice, async (tx) => {
			await tx.write('.shopping-list', 'eggs\n', 'Add eggs');
			await change(store);
		});
		await expect(nested).rejects.toMatchObject({
			status: 500,
			message: 'Sous cannot start a change of the store inside the edit of another change'
		});
		expect(contents(directory)).toEqual(files);
	});

	it('lets a change of another request wait until the edit ends', async () => {
		const { store } = await storeWithFiles();
		let release!: () => void;
		const gate = new Promise<void>((resolve) => (release = resolve));
		const first = store.update(alice, async (tx) => {
			await gate;
			await tx.append('.shopping-list', 'eggs\n', 'Add eggs');
		});
		const second = appendData(store, '.shopping-list', 'bread\n', bob, 'Add bread');
		const third = store.save('Bread', 'Bake.', bob);
		release();
		await Promise.all([first, second, third]);
		expect(await store.readData('.shopping-list')).toBe('milk\neggs\nbread\n');
	});
});

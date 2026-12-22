import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { RecipeStore } from '#lib/server/store.ts';
import { committer, git, remoteWithRecipes, repositoryAt, temporaryDirectory } from '#lib/server/test-helpers.ts';
import { jsonOf } from '../../test-route';
import { GET, POST } from './+server';

it('reads the sync status, and pulls new recipes when it syncs now', async () => {
	const root = temporaryDirectory();
	onTestFinished(root.cleanup);
	const remote = remoteWithRecipes(root.dir, { 'Soup.cook': 'Boil @water.\n' });
	const options = { commitDelayMs: 60_000, syncDelayMs: 60_000, syncIntervalMs: 0, appAuthor: committer, plansDir: 'Plans' };
	const store = new RecipeStore(repositoryAt(path.join(root.dir, 'clone'), remote), options);
	await store.start();
	onTestFinished(() => store.stop());
	const seed = path.join(root.dir, 'seed');
	git(seed, 'pull', '--rebase', 'origin', 'main');
	writeFileSync(path.join(seed, 'Bread.cook'), 'Bake @flour.\n');
	git(seed, 'add', '.');
	git(seed, 'commit', '-m', 'Bread');
	git(seed, 'push', 'origin', 'main');
	const locals = { app: { store } };

	expect(await jsonOf(GET, { locals })).toMatchObject({ remote: true, lastError: null, syncing: false });
	expect(store.list().map((recipe) => recipe.path)).toEqual(['Soup']);
	expect(await jsonOf(POST, { locals })).toMatchObject({ remote: true, lastError: null, syncing: false });
	expect(store.list().map((recipe) => recipe.path)).toEqual(['Bread', 'Soup']);
});

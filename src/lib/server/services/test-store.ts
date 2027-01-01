import { vi } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { RecipeStore } from '../store';
import { committer, repositoryAt, storeOn, temporaryDirectory } from '../test-helpers';

export async function seededStore(files: Record<string, string>): Promise<{ store: RecipeStore; cleanup: () => Promise<void> }> {
	const root = temporaryDirectory();
	const repository = repositoryAt(path.join(root.dir, 'repo'), null);
	const store = storeOn(repository, {
		commitDelayMs: 60_000,
		syncDelayMs: 60_000,
		syncIntervalMs: 0,
		appAuthor: committer,
		plansDir: 'Plans'
	});
	await repository.init();
	for (const [file, content] of Object.entries(files)) {
		const target = path.join(repository.dir, file);
		mkdirSync(path.dirname(target), { recursive: true });
		writeFileSync(target, content);
	}
	// A working copy holds committed files. Sous commits uncommitted data files at start.
	await repository.commit('Seed', committer);
	await store.start();
	return {
		store,
		cleanup: async () => {
			await store.stop();
			root.cleanup();
		}
	};
}

// A barrier: the read of `file` after `skip` earlier reads of it waits for release().
// Meanwhile a second caller can try to read the old text.
export function holdRead(store: RecipeStore, file: string, skip = 0): { reached: Promise<void>; release: () => void } {
	let release!: () => void;
	let reach!: () => void;
	const gate = new Promise<void>((resolve) => (release = resolve));
	const reached = new Promise<void>((resolve) => (reach = resolve));
	const read = store.readData.bind(store);
	let reads = 0;
	vi.spyOn(store, 'readData').mockImplementation(async (name) => {
		const text = await read(name);
		if (name === file && reads++ === skip) {
			reach();
			await gate;
		}
		return text;
	});
	return { reached, release };
}

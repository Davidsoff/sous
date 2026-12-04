import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { RecipeStore } from '../store';
import { committer, repoAt, tempDir } from '../test-helpers';

/** A started store without a remote, seeded with files. */
export async function seededStore(files: Record<string, string>): Promise<{ store: RecipeStore; cleanup: () => Promise<void> }> {
	const root = tempDir();
	const store = new RecipeStore(repoAt(join(root.dir, 'repo'), null), { commitDelayMs: 60_000, syncDelayMs: 60_000, syncIntervalMs: 0, appAuthor: committer });
	await store.repo.init();
	for (const [file, content] of Object.entries(files)) {
		const target = join(store.root, file);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, content);
	}
	await store.start();
	return {
		store,
		cleanup: async () => {
			await store.stop();
			root.cleanup();
		}
	};
}

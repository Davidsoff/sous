import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';
import { defined } from '../cooklang/defined';
import { GitRepository, type Author } from './git';
import { RecipeStore, type StoreOptions } from './store';

export const committer: Author = { name: 'Sous', email: 'sous@test' };
export const alice: Author = { name: 'Alice', email: 'alice@test' };

export function temporaryDirectory(prefix = 'sous-'): { dir: string; cleanup: () => void } {
	const directory = mkdtempSync(nodePath.join(tmpdir(), prefix));
	return {
		dir: directory,
		cleanup: () => {
			rmSync(directory, { recursive: true, force: true });
		}
	};
}

export function git(directory: string, ...arguments_: string[]): string {
	return execFileSync('git', arguments_, {
		cwd: directory,
		encoding: 'utf8',
		env: {
			...process.env,
			GIT_AUTHOR_NAME: 'Bob',
			GIT_AUTHOR_EMAIL: 'bob@test',
			GIT_COMMITTER_NAME: 'Bob',
			GIT_COMMITTER_EMAIL: 'bob@test'
		}
	});
}

export function remoteWithRecipes(root: string, files: Record<string, string>): string {
	const remote = nodePath.join(root, 'remote.git');
	const seed = nodePath.join(root, 'seed');
	git(root, 'init', '--bare', '--initial-branch', 'main', remote);
	git(root, 'init', '--initial-branch', 'main', seed);
	for (const [file, content] of Object.entries(files)) {
		const target = nodePath.join(seed, file);
		mkdirSync(nodePath.dirname(target), { recursive: true });
		writeFileSync(target, content);
	}
	git(seed, 'add', '.');
	git(seed, 'commit', '-m', 'Seed');
	git(seed, 'remote', 'add', 'origin', remote);
	git(seed, 'push', 'origin', 'main');
	return remote;
}

export function repositoryAt(directory: string, remote: string | null, branch = 'main'): GitRepository {
	return new GitRepository({ dir: directory, remote, branch, committer });
}

const repositories = new WeakMap<RecipeStore, GitRepository>();

// A store keeps its Git repository private, so a test looks up the repository that it gave to the store.
export function storeOn(repository: GitRepository, options: StoreOptions): RecipeStore {
	const store = new RecipeStore(repository, options);
	repositories.set(store, repository);
	return store;
}

export function repositoryOf(store: RecipeStore): GitRepository {
	return defined(repositories.get(store));
}

export function directoryOf(store: RecipeStore): string {
	return repositoryOf(store).dir;
}

export async function failure(promise: Promise<unknown>): Promise<unknown> {
	try {
		await promise;
	} catch (error) {
		return error;
	}
	throw new Error('The promise did not fail');
}

export function writeData(
	store: RecipeStore,
	file: string,
	content: string,
	author: Author,
	message: string,
	mode?: 'now' | 'later'
): Promise<void> {
	return store.update(author, (tx) => tx.write(file, content, message), mode);
}

export function appendData(store: RecipeStore, file: string, content: string, author: Author, message: string): Promise<void> {
	return store.update(author, (tx) => tx.append(file, content, message));
}

export function removeData(store: RecipeStore, file: string, author: Author, message: string): Promise<void> {
	return store.update(author, (tx) => tx.remove(file, message), 'now');
}

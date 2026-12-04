import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GitRepo, type Author } from './git';

export const committer: Author = { name: 'Sous', email: 'sous@test' };
export const alice: Author = { name: 'Alice', email: 'alice@test' };

export function tempDir(prefix = 'sous-'): { dir: string; cleanup: () => void } {
	const dir = mkdtempSync(join(tmpdir(), prefix));
	return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

export function git(dir: string, ...args: string[]): string {
	return execFileSync('git', args, {
		cwd: dir,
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

/** A bare remote with one commit on `main`, plus a helper to make clones of it. */
export function remoteWithRecipes(root: string, files: Record<string, string>): string {
	const remote = join(root, 'remote.git');
	const seed = join(root, 'seed');
	execFileSync('git', ['init', '--bare', '--initial-branch', 'main', remote]);
	execFileSync('git', ['init', '--initial-branch', 'main', seed]);
	for (const [file, content] of Object.entries(files)) {
		const target = join(seed, file);
		execFileSync('mkdir', ['-p', join(target, '..')]);
		execFileSync('sh', ['-c', 'cat > "$1"', 'sh', target], { input: content });
	}
	git(seed, 'add', '.');
	git(seed, 'commit', '-m', 'Seed');
	git(seed, 'remote', 'add', 'origin', remote);
	git(seed, 'push', 'origin', 'main');
	return remote;
}

export function repoAt(dir: string, remote: string | null, branch = 'main'): GitRepo {
	return new GitRepo({ dir, remote, branch, committer });
}

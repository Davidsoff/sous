import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import nodePath from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	gitConfigEnvironment,
	GitError,
	GitRepository,
	NETWORK_TIMEOUT_MS,
	parseLog,
	remoteAuthEnvironment,
	sshEnvironment,
	tokenAuthEnvironment
} from './git';
import { alice, failure, git, remoteWithRecipes, repositoryAt, temporaryDirectory } from './test-helpers';

let root: { dir: string; cleanup: () => void };

beforeEach(() => {
	root = temporaryDirectory();
});
afterEach(() => {
	root.cleanup();
});

// A test that checks several cases starts each case in a new folder.
function nextCase(): void {
	root.cleanup();
	root = temporaryDirectory();
}

// Git revision syntax, not a template placeholder.
const TREE = '^{tree}';

// The fake SSH hangs. With the stall pattern '*receive-pack*', it serves fetches and hangs only on a push.
function slowRepository(directory: string, remote = 'ssh://git@example.invalid/recipes.git', stall = '*') {
	const script = `case "$1" in ${stall}) sleep 30;; *) eval "$1";; esac`;
	const env = { GIT_SSH_COMMAND: `sh -c '${script}'`, GIT_SSH_VARIANT: 'simple' };
	return new GitRepository({ dir: directory, remote, branch: 'main', committer: alice, env, networkTimeoutMs: 500 });
}

describe('environment helpers', () => {
	it('passes config through the environment', () => {
		expect(
			gitConfigEnvironment([
				['a.b', '1'],
				['c.d', '2']
			])
		).toEqual({
			GIT_CONFIG_COUNT: '2',
			GIT_CONFIG_KEY_0: 'a.b',
			GIT_CONFIG_VALUE_0: '1',
			GIT_CONFIG_KEY_1: 'c.d',
			GIT_CONFIG_VALUE_1: '2'
		});
	});

	it('builds a basic auth header for tokens', () => {
		const { GIT_CONFIG_KEY_0: key, GIT_CONFIG_VALUE_0: value } = tokenAuthEnvironment('x-access-token', 'secret');
		expect(key).toBe('http.extraHeader');
		expect(value).toBe(`Authorization: Basic ${Buffer.from('x-access-token:secret').toString('base64')}`);
	});

	it('builds an ssh command', () => {
		const { GIT_SSH_COMMAND: plain } = sshEnvironment("/keys/it's", null);
		const { GIT_SSH_COMMAND: withHosts } = sshEnvironment('/k', '/hosts');
		expect(plain).toBe(
			"ssh -i '/keys/it'\\''s' -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=30 -o ServerAliveInterval=15"
		);
		expect(withHosts).toBe(
			"ssh -i '/k' -o IdentitiesOnly=yes -o UserKnownHostsFile='/hosts' -o StrictHostKeyChecking=yes -o ConnectTimeout=30 -o ServerAliveInterval=15"
		);
	});

	it('picks the credentials for the remote', () => {
		const none = { token: null, tokenUser: 'u', sshKeyFile: null, knownHostsFile: null };
		expect(remoteAuthEnvironment(none)).toEqual({});
		expect(remoteAuthEnvironment({ ...none, token: 't' })).toEqual(tokenAuthEnvironment('u', 't'));
		expect(remoteAuthEnvironment({ ...none, token: 't', sshKeyFile: '/k', knownHostsFile: '/h' })).toEqual(sshEnvironment('/k', '/h'));
	});

	it('parses log records', () => {
		expect(parseLog('a\u{1F}Alice\u{1F}a@x\u{1F}2026-01-01\u{1F}Add\u{1E}\nb\u{1F}Bob\u{1F}b@x\u{1F}2026-01-02\u{1F}\u{1E}')).toEqual([
			{ hash: 'a', author: 'Alice', email: 'a@x', date: '2026-01-01', message: 'Add' },
			{ hash: 'b', author: 'Bob', email: 'b@x', date: '2026-01-02', message: '' }
		]);
		expect(parseLog('d\u{1E}')).toEqual([{ hash: 'd', author: '', email: '', date: '', message: '' }]);
		expect(parseLog('c\u{1F}Cem\u{1F}c@x\u{1F}2026-01-03\u{1E}')).toEqual([
			{ hash: 'c', author: 'Cem', email: 'c@x', date: '2026-01-03', message: '' }
		]);
	});
});

describe('GitRepo without a remote', () => {
	it('initialises, commits and logs, also in a new folder or an existing repository', async () => {
		const directory = nodePath.join(root.dir, 'local');
		const repository = repositoryAt(directory, null);
		await repository.init();
		expect(await repository.head()).toBeNull();
		expect(await repository.log(null)).toEqual([]);
		writeFileSync(nodePath.join(directory, 'Soup [v2].cook'), 'Boil @water.');
		const commit = await repository.commit('Add soup', alice, ['Soup [v2].cook']);
		expect(commit?.hash).toMatch(/^[0-9a-f]{40}$/v);
		expect(await repository.commit('Nothing', alice, ['Soup [v2].cook'])).toBeNull();
		const soupLog = await repository.log('Soup [v2].cook');
		const entry = soupLog.at(0);
		expect(entry).toMatchObject({ hash: commit?.hash, author: 'Alice', email: 'alice@test', message: 'Add soup' });
		expect(entry?.date).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:[+\-]\d{2}:\d{2}|Z)$/v);
		expect(git(directory, 'remote').trim()).toBe('');
		expect(git(directory, 'log', '-1', '--format=%cn <%ce>').trim()).toBe('Sous <sous@test>');
		expect(await repository.sync()).toEqual({ pushed: false });
		expect(git(directory, 'status', '--porcelain')).toBe('');
		{
			nextCase();
			const directory = nodePath.join(root.dir, 'local');
			const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'x\n' });
			mkdirSync(directory);
			writeFileSync(nodePath.join(directory, 'Mine.cook'), 'mine\n');
			await repositoryAt(directory, remote).init();
			expect(readFileSync(nodePath.join(directory, 'Mine.cook'), 'utf8')).toBe('mine\n');
			expect(git(directory, 'remote', 'get-url', 'origin').trim()).toBe(remote);
			expect(git(directory, 'branch', '--show-current').trim()).toBe('main');
		}
		{
			nextCase();
			const directory = nodePath.join(root.dir, 'local');
			await repositoryAt(directory, null).init();
			await repositoryAt(directory, '/somewhere.git').init();
			expect(git(directory, 'remote', 'get-url', 'origin').trim()).toBe('/somewhere.git');
			await repositoryAt(directory, '/elsewhere.git').init();
			expect(git(directory, 'remote', 'get-url', 'origin').trim()).toBe('/elsewhere.git');
		}
	});

	it('commits everything when no paths are given, skips unknown paths and commits paths literally', async () => {
		const directory = nodePath.join(root.dir, 'local');
		const repository = repositoryAt(directory, null);
		await repository.init();
		writeFileSync(nodePath.join(directory, 'a.cook'), 'A');
		expect(await repository.commit('Only ghosts', alice, ['ghost.cook'])).toBeNull();
		expect(git(directory, 'status', '--porcelain')).toBe('?? a.cook\n');
		expect(await repository.commit('All', alice)).not.toBeNull();
		const entries = await repository.log(null);
		expect(entries.map((e) => e.message)).toEqual(['All']);
		rmSync(nodePath.join(directory, 'a.cook'));
		expect(await repository.commit('Delete', alice, ['a.cook', 'ghost.cook'])).toMatchObject({ paths: ['a.cook'] });
		{
			nextCase();
			const directory = nodePath.join(root.dir, 'local');
			const repository = repositoryAt(directory, null);
			await repository.init();
			writeFileSync(nodePath.join(directory, '*.cook'), 'Star');
			writeFileSync(nodePath.join(directory, 'b.cook'), 'B');
			expect(await repository.commit('Star', alice, ['*.cook'])).not.toBeNull();
			expect(git(directory, 'ls-files').trim()).toBe('*.cook');
		}
	});

	it('commits only its own paths when the index holds a file of a failed commit by another author', async () => {
		const directory = nodePath.join(root.dir, 'local');
		const repository = repositoryAt(directory, null);
		await repository.init();
		const bob = { name: 'Bob', email: 'bob@test' };
		const run = repository.run.bind(repository);
		vi.spyOn(repository, 'run').mockImplementation(async (arguments_, ...rest) => {
			if (arguments_[0] === 'commit' && arguments_.includes('Add soup')) throw new Error('disk full');
			return run(arguments_, ...rest);
		});
		writeFileSync(nodePath.join(directory, 'Soup.cook'), 'Boil @water.');
		await expect(repository.commit('Add soup', alice, ['Soup.cook'])).rejects.toThrow('disk full');
		writeFileSync(nodePath.join(directory, 'Bread.cook'), 'Bake @flour.');
		expect(await repository.commit('Add bread', bob, ['Bread.cook'])).not.toBeNull();
		expect(git(directory, 'show', '--name-only', '--format=%an', 'HEAD').trim().split('\n')).toEqual(['Bob', '', 'Bread.cook']);
		expect(git(directory, 'status', '--porcelain')).toBe('A  Soup.cook\n');
	});

	it('lists the uncommitted paths: staged, not staged and untracked, with both names of a rename', async () => {
		const directory = nodePath.join(root.dir, 'local');
		const repository = repositoryAt(directory, null);
		await repository.init();
		expect(await repository.uncommittedPaths()).toEqual([]);
		writeFileSync(nodePath.join(directory, 'Soup.cook'), 'Boil @water.');
		writeFileSync(nodePath.join(directory, 'Stew.cook'), 'Stir.');
		await repository.commit('Add soup and stew', alice);
		git(directory, 'mv', 'Soup.cook', 'Broth.cook');
		writeFileSync(nodePath.join(directory, 'Stew.cook'), 'Stir @carrots.');
		mkdirSync(nodePath.join(directory, 'Plans'));
		writeFileSync(nodePath.join(directory, 'Plans', '2026-W52.menu'), '== Monday ==');
		expect(await repository.uncommittedPaths()).toEqual(['Broth.cook', 'Soup.cook', 'Stew.cook', 'Plans/2026-W52.menu']);
	});

	it('shows old versions, following renames, and refuses a hash git does not know', async () => {
		const directory = nodePath.join(root.dir, 'local');
		const repository = repositoryAt(directory, null);
		await repository.init();
		const body = 'Boil @water{1%l}.\n\nAdd @salt{1%tsp}.\n\nAdd @pasta{500%g} and cook ~{10%minutes}.\n';
		writeFileSync(nodePath.join(directory, 'old.cook'), `${body}v1\n`);
		const first = (await repository.commit('v1', alice))!.hash;
		git(directory, 'mv', 'old.cook', 'new.cook');
		writeFileSync(nodePath.join(directory, 'new.cook'), `${body}v2\n`);
		const second = (await repository.commit('v2', alice))!.hash;
		expect(await repository.show(second, 'new.cook')).toBe(`${body}v2\n`);
		expect(await repository.show(first, 'new.cook')).toBe(`${body}v1\n`);
		expect(await repository.show(first.slice(0, 8), 'new.cook')).toBe(`${body}v1\n`);
		const entries = await repository.log('new.cook');
		expect(entries.map((e) => e.message)).toEqual(['v2', 'v1']);
		await expect(repository.show('HEAD~1', 'new.cook')).rejects.toThrow('That is not a version hash');
		{
			nextCase();
			const directory = nodePath.join(root.dir, 'local');
			const repository = repositoryAt(directory, null);
			await repository.init();
			writeFileSync(nodePath.join(directory, 'a.cook'), 'A');
			const first = (await repository.commit('A', alice))!.hash;
			writeFileSync(nodePath.join(directory, 'b.cook'), 'B');
			const second = (await repository.commit('B', alice))!.hash;
			const tree = git(directory, 'rev-parse', `${second}${TREE}`).trim();
			const missing = { name: 'InputError', message: 'This version of the recipe does not exist', status: 400 };
			await expect(repository.show('0'.repeat(40), 'a.cook')).rejects.toMatchObject(missing);
			await expect(repository.show('deadbeef', 'a.cook')).rejects.toMatchObject(missing);
			await expect(repository.show(first, 'b.cook')).rejects.toMatchObject(missing);
			await expect(repository.show(tree, 'a.cook')).rejects.toMatchObject(missing);
			expect(await repository.show(second.slice(0, 7), 'b.cook')).toBe('B');
		}
	});

	it('shows a file at a commit that did not change it', async () => {
		const directory = nodePath.join(root.dir, 'local');
		const repository = repositoryAt(directory, null);
		await repository.init();
		writeFileSync(nodePath.join(directory, 'a.cook'), 'A');
		await repository.commit('A', alice);
		writeFileSync(nodePath.join(directory, 'b.cook'), 'B');
		const later = (await repository.commit('B', alice))!.hash;
		expect(await repository.show(later, 'a.cook')).toBe('A');
	});

	it('refuses revisions that are not commit hashes', async () => {
		const directory = nodePath.join(root.dir, 'local');
		const repository = repositoryAt(directory, null);
		await repository.init();
		writeFileSync(nodePath.join(directory, 'a.cook'), 'A');
		const hash = (await repository.commit('A', alice))!.hash;
		for (const bad of ['HEAD~1', `x${hash}`, `${hash}^`, `--output=/tmp/${hash}`, hash.slice(0, 6)]) {
			await expect(repository.show(bad, 'a.cook')).rejects.toMatchObject({
				name: 'InputError',
				message: 'That is not a version hash',
				status: 400
			});
		}
	});

	it('reports git failures, and does not call too much output a timeout', async () => {
		const repository = repositoryAt(nodePath.join(root.dir, 'local'), null);
		await repository.init();
		const error = await failure(repository.run(['frobnicate']));
		expect(error).toBeInstanceOf(GitError);
		expect(error).toMatchObject({
			name: 'GitError',
			message: "git frobnicate failed: git: 'frobnicate' is not a git command. See 'git --help'.",
			args: ['frobnicate']
		});
		{
			nextCase();
			const repository = repositoryAt(nodePath.join(root.dir, 'local'), null);
			await repository.init();
			const error = await failure(repository.run(['-c', 'alias.big=!head -c 70000000 /dev/zero', 'big'], {}, 60_000));
			expect(error).toMatchObject({ name: 'GitError', message: expect.stringMatching(/^git -c failed: .*maxBuffer/v) as string });
		}
	});

	it('reports failures without output, and does not hide them in the log', async () => {
		const repository = repositoryAt(nodePath.join(root.dir, 'missing'), null);
		await expect(repository.run(['status'])).rejects.toMatchObject({
			message: expect.stringMatching(/^git status failed: .*ENOENT/v) as string,
			stderr: ''
		});
		await expect(repository.log(null)).rejects.toBeInstanceOf(GitError);
	});
});

describe('GitRepo with a remote', () => {
	it('clones, pushes and pulls, and does not push when it only pulls', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'Cook @pasta.\n' });
		const a = repositoryAt(nodePath.join(root.dir, 'a'), remote);
		const b = repositoryAt(nodePath.join(root.dir, 'b'), remote);
		await a.init();
		await b.init();
		expect(readFileSync(nodePath.join(a.dir, 'Pasta.cook'), 'utf8')).toBe('Cook @pasta.\n');

		writeFileSync(nodePath.join(a.dir, 'Soup.cook'), 'Boil @water.\n');
		await a.commit('Add soup', alice);
		expect(await a.sync()).toEqual({ pushed: true });

		expect(await b.sync()).toEqual({ pushed: false });
		expect(existsSync(nodePath.join(b.dir, 'Soup.cook'))).toBe(true);
		expect(await b.sync()).toEqual({ pushed: false });
		{
			nextCase();
			const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'x\n' });
			const a = repositoryAt(nodePath.join(root.dir, 'a'), remote);
			const b = repositoryAt(nodePath.join(root.dir, 'b'), remote);
			await a.init();
			await b.init();
			git(b.dir, 'config', 'remote.origin.pushurl', nodePath.join(root.dir, 'read-only.git'));
			writeFileSync(nodePath.join(a.dir, 'Soup.cook'), 'Boil @water.\n');
			await a.commit('Add soup', alice);
			await a.sync();
			expect(await b.sync()).toEqual({ pushed: false });
			expect(existsSync(nodePath.join(b.dir, 'Soup.cook'))).toBe(true);
		}
	});

	it('rebases local work on top of remote changes, local lines winning', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'line one\n' });
		const a = repositoryAt(nodePath.join(root.dir, 'a'), remote);
		const b = repositoryAt(nodePath.join(root.dir, 'b'), remote);
		await a.init();
		await b.init();
		writeFileSync(nodePath.join(a.dir, 'Pasta.cook'), 'from a\n');
		await a.commit('A edits', alice);
		await a.sync();
		writeFileSync(nodePath.join(b.dir, 'Pasta.cook'), 'from b\n');
		writeFileSync(nodePath.join(b.dir, 'Other.cook'), 'other\n');
		await b.commit('B edits', alice);
		expect(await b.sync()).toEqual({ pushed: true });
		expect(readFileSync(nodePath.join(b.dir, 'Pasta.cook'), 'utf8')).toBe('from b\n');
		expect(git(b.dir, 'log', '--format=%s').trim().split('\n')).toEqual(['B edits', 'A edits', 'Seed']);
	});

	it('clones a missing branch from the default branch and pushes it', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'x\n' });
		const repository = repositoryAt(nodePath.join(root.dir, 'a'), remote, 'recipes');
		await repository.init();
		expect(git(repository.dir, 'branch', '--show-current').trim()).toBe('recipes');
		expect(await repository.sync()).toEqual({ pushed: true });
		expect(git(root.dir, 'ls-remote', '--heads', remote, 'recipes')).toContain('refs/heads/recipes');
	});

	it('fills an empty local repository from the remote', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'x\n' });
		const directory = nodePath.join(root.dir, 'a');
		const repository = new GitRepository({ dir: directory, remote, branch: 'main', committer: alice });
		await repositoryAt(directory, null).init();
		await repository.init();
		expect(await repository.sync()).toEqual({ pushed: false });
		expect(readFileSync(nodePath.join(directory, 'Pasta.cook'), 'utf8')).toBe('x\n');
	});

	it('stops when the clone fails for another reason than a missing branch', async () => {
		const repository = repositoryAt(nodePath.join(root.dir, 'a'), nodePath.join(root.dir, 'nothing-here.git'));
		await expect(repository.init()).rejects.toMatchObject({ args: expect.arrayContaining(['--branch']) as string[] });
	});

	it('does nothing for an empty remote and an empty clone', async () => {
		const remote = nodePath.join(root.dir, 'empty.git');
		git(root.dir, 'init', '--bare', '--initial-branch', 'main', remote);
		const repository = repositoryAt(nodePath.join(root.dir, 'a'), remote);
		await repository.init();
		expect(await repository.sync()).toEqual({ pushed: false });
	});

	it('lists the paths of the commits that the remote branch does not have, each path once, with both names of a rename', async () => {
		const remote = nodePath.join(root.dir, 'empty.git');
		git(root.dir, 'init', '--bare', '--initial-branch', 'main', remote);
		const repository = repositoryAt(nodePath.join(root.dir, 'a'), remote);
		await repository.init();
		expect(await repository.unpushedPaths()).toEqual([]);
		writeFileSync(nodePath.join(repository.dir, 'Soup.cook'), 'Boil @water.');
		await repository.commit('Add soup', alice);
		expect(await repository.unpushedPaths()).toEqual(['Soup.cook']);
		await repository.sync();
		expect(await repository.unpushedPaths()).toEqual([]);
		writeFileSync(nodePath.join(repository.dir, 'Soup.cook'), 'Boil @water and @salt.');
		await repository.commit('Salt soup', alice);
		git(repository.dir, 'mv', 'Soup.cook', 'Broth.cook');
		await repository.commit('Rename soup', alice);
		expect(await repository.unpushedPaths()).toEqual(['Broth.cook', 'Soup.cook']);
	});

	it('aborts a rebase that cannot be resolved', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'x\n' });
		const a = repositoryAt(nodePath.join(root.dir, 'a'), remote);
		const b = repositoryAt(nodePath.join(root.dir, 'b'), remote);
		await a.init();
		await b.init();
		rmSync(nodePath.join(a.dir, 'Pasta.cook'));
		await a.commit('Delete', alice);
		await a.sync();
		writeFileSync(nodePath.join(b.dir, 'Pasta.cook'), 'changed\n');
		await b.commit('Change', alice);
		await expect(b.sync()).rejects.toBeInstanceOf(GitError);
		expect(existsSync(nodePath.join(b.dir, '.git', 'rebase-merge'))).toBe(false);
		expect(readFileSync(nodePath.join(b.dir, 'Pasta.cook'), 'utf8')).toBe('changed\n');
	});
});

describe('GitRepo time limits', () => {
	it('waits 30 minutes for the network by default and lets git stop a stalled HTTP transfer', async () => {
		expect(NETWORK_TIMEOUT_MS).toBe(1_800_000);
		const repository = repositoryAt(nodePath.join(root.dir, 'a'), null);
		await repository.init();
		const env = await repository.run(['-c', 'alias.env=!printenv GIT_HTTP_LOW_SPEED_LIMIT GIT_HTTP_LOW_SPEED_TIME', 'env']);
		expect(env).toBe('1000\n60\n');
	});

	it('stops a clone, a fetch and a push that take too long', async () => {
		const started = Date.now();
		await expect(slowRepository(nodePath.join(root.dir, 'a')).init()).rejects.toMatchObject({
			name: 'GitError',
			message: 'git clone took longer than 0.5 s',
			args: expect.arrayContaining(['clone']) as string[]
		});
		expect(Date.now() - started).toBeLessThan(5000);
		{
			nextCase();
			const directory = nodePath.join(root.dir, 'a');
			mkdirSync(directory);
			writeFileSync(nodePath.join(directory, 'Mine.cook'), 'mine\n');
			const repository = slowRepository(directory);
			await repository.init();
			await expect(repository.sync()).rejects.toMatchObject({
				message: 'git fetch took longer than 0.5 s',
				args: expect.arrayContaining(['fetch']) as string[]
			});
		}
		{
			nextCase();
			const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'x\n' });
			const directory = nodePath.join(root.dir, 'a');
			await repositoryAt(directory, remote).init();
			const repository = slowRepository(directory, `ssh://git@example.invalid${remote}`, '*receive-pack*');
			await repository.init();
			writeFileSync(nodePath.join(directory, 'Soup.cook'), 'Boil @water.\n');
			await repository.commit('Add soup', alice);
			await expect(repository.sync()).rejects.toMatchObject({
				message: 'git push took longer than 0.5 s',
				args: expect.arrayContaining(['push']) as string[]
			});
		}
	});
});

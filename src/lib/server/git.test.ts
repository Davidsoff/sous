import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gitConfigEnv, GitError, GitRepo, NETWORK_TIMEOUT_MS, parseLog, remoteAuthEnv, sshEnv, tokenAuthEnv } from './git';
import { alice, git, remoteWithRecipes, repoAt, tempDir } from './test-helpers';

let root: { dir: string; cleanup: () => void };

beforeEach(() => {
	root = tempDir();
});
afterEach(() => root.cleanup());

describe('environment helpers', () => {
	it('passes config through the environment', () => {
		expect(
			gitConfigEnv([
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
		const env = tokenAuthEnv('x-access-token', 'secret');
		expect(env.GIT_CONFIG_KEY_0).toBe('http.extraHeader');
		expect(env.GIT_CONFIG_VALUE_0).toBe(`Authorization: Basic ${Buffer.from('x-access-token:secret').toString('base64')}`);
	});

	it('builds an ssh command', () => {
		expect(sshEnv("/keys/it's", null).GIT_SSH_COMMAND).toBe(
			"ssh -i '/keys/it'\\''s' -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=30 -o ServerAliveInterval=15"
		);
		expect(sshEnv('/k', '/hosts').GIT_SSH_COMMAND).toBe(
			"ssh -i '/k' -o IdentitiesOnly=yes -o UserKnownHostsFile='/hosts' -o StrictHostKeyChecking=yes -o ConnectTimeout=30 -o ServerAliveInterval=15"
		);
	});

	it('picks the credentials for the remote', () => {
		const none = { token: null, tokenUser: 'u', sshKeyFile: null, knownHostsFile: null };
		expect(remoteAuthEnv(none)).toEqual({});
		expect(remoteAuthEnv({ ...none, token: 't' })).toEqual(tokenAuthEnv('u', 't'));
		expect(remoteAuthEnv({ ...none, token: 't', sshKeyFile: '/k', knownHostsFile: '/h' })).toEqual(sshEnv('/k', '/h'));
	});

	it('parses log records', () => {
		expect(parseLog('a\x1fAlice\x1fa@x\x1f2026-01-01\x1fAdd\x1e\nb\x1fBob\x1fb@x\x1f2026-01-02\x1f\x1e')).toEqual([
			{ hash: 'a', author: 'Alice', email: 'a@x', date: '2026-01-01', message: 'Add' },
			{ hash: 'b', author: 'Bob', email: 'b@x', date: '2026-01-02', message: '' }
		]);
		expect(parseLog('c\x1fCem\x1fc@x\x1f2026-01-03\x1e')).toEqual([
			{ hash: 'c', author: 'Cem', email: 'c@x', date: '2026-01-03', message: '' }
		]);
	});
});

describe('GitRepo without a remote', () => {
	it('initialises, commits and logs', async () => {
		const dir = join(root.dir, 'local');
		const repo = repoAt(dir, null);
		await repo.init();
		expect(await repo.head()).toBeNull();
		expect(await repo.log(null)).toEqual([]);
		writeFileSync(join(dir, 'Soup [v2].cook'), 'Boil @water.');
		const hash = await repo.commit('Add soup', alice, ['Soup [v2].cook']);
		expect(hash).toMatch(/^[0-9a-f]{40}$/);
		expect(await repo.commit('Nothing', alice, ['Soup [v2].cook'])).toBeNull();
		const [entry] = await repo.log('Soup [v2].cook');
		expect(entry).toMatchObject({ hash, author: 'Alice', email: 'alice@test', message: 'Add soup' });
		expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}([+-]\d{2}:\d{2}|Z)$/);
		expect(git(dir, 'remote').trim()).toBe('');
		expect(git(dir, 'log', '-1', '--format=%cn <%ce>').trim()).toBe('Sous <sous@test>');
		expect(await repo.sync()).toEqual({ pushed: false });
		expect(git(dir, 'status', '--porcelain')).toBe('');
	});

	it('commits everything when no paths are given and skips unknown paths', async () => {
		const dir = join(root.dir, 'local');
		const repo = repoAt(dir, null);
		await repo.init();
		writeFileSync(join(dir, 'a.cook'), 'A');
		expect(await repo.commit('Only ghosts', alice, ['ghost.cook'])).toBeNull();
		expect(git(dir, 'status', '--porcelain')).toBe('?? a.cook\n');
		expect(await repo.commit('All', alice)).not.toBeNull();
		expect((await repo.log(null)).map((e) => e.message)).toEqual(['All']);
		rmSync(join(dir, 'a.cook'));
		expect(await repo.commit('Delete', alice, ['a.cook', 'ghost.cook'])).not.toBeNull();
	});

	it('shows old versions, following renames', async () => {
		const dir = join(root.dir, 'local');
		const repo = repoAt(dir, null);
		await repo.init();
		const body = 'Boil @water{1%l}.\n\nAdd @salt{1%tsp}.\n\nAdd @pasta{500%g} and cook ~{10%minutes}.\n';
		writeFileSync(join(dir, 'old.cook'), `${body}v1\n`);
		const first = (await repo.commit('v1', alice))!;
		git(dir, 'mv', 'old.cook', 'new.cook');
		writeFileSync(join(dir, 'new.cook'), `${body}v2\n`);
		const second = (await repo.commit('v2', alice))!;
		expect(await repo.show(second, 'new.cook')).toBe(`${body}v2\n`);
		expect(await repo.show(first, 'new.cook')).toBe(`${body}v1\n`);
		expect(await repo.show(first.slice(0, 8), 'new.cook')).toBe(`${body}v1\n`);
		expect((await repo.log('new.cook')).map((e) => e.message)).toEqual(['v2', 'v1']);
		await expect(repo.show('HEAD~1', 'new.cook')).rejects.toThrow('That is not a version hash');
	});

	it('commits paths literally, not as patterns', async () => {
		const dir = join(root.dir, 'local');
		const repo = repoAt(dir, null);
		await repo.init();
		writeFileSync(join(dir, '*.cook'), 'Star');
		writeFileSync(join(dir, 'b.cook'), 'B');
		expect(await repo.commit('Star', alice, ['*.cook'])).not.toBeNull();
		expect(git(dir, 'ls-files').trim()).toBe('*.cook');
	});

	it('shows a file at a commit that did not change it', async () => {
		const dir = join(root.dir, 'local');
		const repo = repoAt(dir, null);
		await repo.init();
		writeFileSync(join(dir, 'a.cook'), 'A');
		await repo.commit('A', alice);
		writeFileSync(join(dir, 'b.cook'), 'B');
		const later = (await repo.commit('B', alice))!;
		expect(await repo.show(later, 'a.cook')).toBe('A');
	});

	it('refuses revisions that are not commit hashes', async () => {
		const dir = join(root.dir, 'local');
		const repo = repoAt(dir, null);
		await repo.init();
		writeFileSync(join(dir, 'a.cook'), 'A');
		const hash = (await repo.commit('A', alice))!;
		for (const bad of ['HEAD~1', `x${hash}`, `${hash}^`, `--output=/tmp/${hash}`, hash.slice(0, 6)]) {
			await expect(repo.show(bad, 'a.cook')).rejects.toMatchObject({
				name: 'InputError',
				message: 'That is not a version hash',
				status: 400
			});
		}
	});

	it('refuses with status 400 a hash git does not know, or a version without the recipe', async () => {
		const dir = join(root.dir, 'local');
		const repo = repoAt(dir, null);
		await repo.init();
		writeFileSync(join(dir, 'a.cook'), 'A');
		const first = (await repo.commit('A', alice))!;
		writeFileSync(join(dir, 'b.cook'), 'B');
		const second = (await repo.commit('B', alice))!;
		const tree = git(dir, 'rev-parse', `${second}^{tree}`).trim();
		const missing = { name: 'InputError', message: 'This version of the recipe does not exist', status: 400 };
		await expect(repo.show('0'.repeat(40), 'a.cook')).rejects.toMatchObject(missing);
		await expect(repo.show('deadbeef', 'a.cook')).rejects.toMatchObject(missing);
		await expect(repo.show(first, 'b.cook')).rejects.toMatchObject(missing);
		await expect(repo.show(tree, 'a.cook')).rejects.toMatchObject(missing);
		expect(await repo.show(second.slice(0, 7), 'b.cook')).toBe('B');
	});

	it('reports git failures', async () => {
		const repo = repoAt(join(root.dir, 'local'), null);
		await repo.init();
		const error = await repo.run(['frobnicate']).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(GitError);
		expect(error).toMatchObject({
			name: 'GitError',
			message: "git frobnicate failed: git: 'frobnicate' is not a git command. See 'git --help'.",
			args: ['frobnicate']
		});
	});

	it('does not call too much output a timeout', async () => {
		const repo = repoAt(join(root.dir, 'local'), null);
		await repo.init();
		const error = await repo.run(['-c', 'alias.big=!head -c 70000000 /dev/zero', 'big'], {}, 60_000).catch((e: unknown) => e);
		expect(error).toMatchObject({ name: 'GitError', message: expect.stringMatching(/^git -c failed: .*maxBuffer/) });
	});

	it('reports failures without output, and does not hide them in the log', async () => {
		const repo = repoAt(join(root.dir, 'missing'), null);
		await expect(repo.run(['status'])).rejects.toMatchObject({
			message: expect.stringMatching(/^git status failed: .*ENOENT/),
			stderr: ''
		});
		await expect(repo.log(null)).rejects.toBeInstanceOf(GitError);
	});

	it('keeps files in a folder that has no repository yet', async () => {
		const dir = join(root.dir, 'local');
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'x\n' });
		mkdirSync(dir);
		writeFileSync(join(dir, 'Mine.cook'), 'mine\n');
		await repoAt(dir, remote).init();
		expect(readFileSync(join(dir, 'Mine.cook'), 'utf8')).toBe('mine\n');
		expect(git(dir, 'remote', 'get-url', 'origin').trim()).toBe(remote);
		expect(git(dir, 'branch', '--show-current').trim()).toBe('main');
	});

	it('adds a remote to an existing repository', async () => {
		const dir = join(root.dir, 'local');
		await repoAt(dir, null).init();
		await repoAt(dir, '/somewhere.git').init();
		expect(git(dir, 'remote', 'get-url', 'origin').trim()).toBe('/somewhere.git');
		await repoAt(dir, '/elsewhere.git').init();
		expect(git(dir, 'remote', 'get-url', 'origin').trim()).toBe('/elsewhere.git');
	});
});

describe('GitRepo with a remote', () => {
	it('clones, pushes and pulls', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'Cook @pasta.\n' });
		const a = repoAt(join(root.dir, 'a'), remote);
		const b = repoAt(join(root.dir, 'b'), remote);
		await a.init();
		await b.init();
		expect(readFileSync(join(a.dir, 'Pasta.cook'), 'utf8')).toBe('Cook @pasta.\n');

		writeFileSync(join(a.dir, 'Soup.cook'), 'Boil @water.\n');
		await a.commit('Add soup', alice);
		expect(await a.sync()).toEqual({ pushed: true });

		expect(await b.sync()).toEqual({ pushed: false });
		expect(existsSync(join(b.dir, 'Soup.cook'))).toBe(true);
		expect(await b.sync()).toEqual({ pushed: false });
	});

	it('rebases local work on top of remote changes, local lines winning', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'line one\n' });
		const a = repoAt(join(root.dir, 'a'), remote);
		const b = repoAt(join(root.dir, 'b'), remote);
		await a.init();
		await b.init();
		writeFileSync(join(a.dir, 'Pasta.cook'), 'from a\n');
		await a.commit('A edits', alice);
		await a.sync();
		writeFileSync(join(b.dir, 'Pasta.cook'), 'from b\n');
		writeFileSync(join(b.dir, 'Other.cook'), 'other\n');
		await b.commit('B edits', alice);
		expect(await b.sync()).toEqual({ pushed: true });
		expect(readFileSync(join(b.dir, 'Pasta.cook'), 'utf8')).toBe('from b\n');
		expect(git(b.dir, 'log', '--format=%s').trim().split('\n')).toEqual(['B edits', 'A edits', 'Seed']);
	});

	it('clones a missing branch from the default branch and pushes it', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'x\n' });
		const repo = repoAt(join(root.dir, 'a'), remote, 'recipes');
		await repo.init();
		expect(git(repo.dir, 'branch', '--show-current').trim()).toBe('recipes');
		expect(await repo.sync()).toEqual({ pushed: true });
		expect(git(root.dir, 'ls-remote', '--heads', remote, 'recipes')).toContain('refs/heads/recipes');
	});

	it('fills an empty local repository from the remote', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'x\n' });
		const dir = join(root.dir, 'a');
		const repo = new GitRepo({ dir, remote, branch: 'main', committer: alice });
		await repoAt(dir, null).init();
		await repo.init();
		expect(await repo.sync()).toEqual({ pushed: false });
		expect(readFileSync(join(dir, 'Pasta.cook'), 'utf8')).toBe('x\n');
	});

	it('does not push when it only pulls', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'x\n' });
		const a = repoAt(join(root.dir, 'a'), remote);
		const b = repoAt(join(root.dir, 'b'), remote);
		await a.init();
		await b.init();
		git(b.dir, 'config', 'remote.origin.pushurl', join(root.dir, 'read-only.git'));
		writeFileSync(join(a.dir, 'Soup.cook'), 'Boil @water.\n');
		await a.commit('Add soup', alice);
		await a.sync();
		expect(await b.sync()).toEqual({ pushed: false });
		expect(existsSync(join(b.dir, 'Soup.cook'))).toBe(true);
	});

	it('stops when the clone fails for another reason than a missing branch', async () => {
		const repo = repoAt(join(root.dir, 'a'), join(root.dir, 'nothing-here.git'));
		await expect(repo.init()).rejects.toMatchObject({ args: expect.arrayContaining(['--branch']) });
	});

	it('does nothing for an empty remote and an empty clone', async () => {
		const remote = join(root.dir, 'empty.git');
		git(root.dir, 'init', '--bare', '--initial-branch', 'main', remote);
		const repo = repoAt(join(root.dir, 'a'), remote);
		await repo.init();
		expect(await repo.sync()).toEqual({ pushed: false });
	});

	it('aborts a rebase that cannot be resolved', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'x\n' });
		const a = repoAt(join(root.dir, 'a'), remote);
		const b = repoAt(join(root.dir, 'b'), remote);
		await a.init();
		await b.init();
		rmSync(join(a.dir, 'Pasta.cook'));
		await a.commit('Delete', alice);
		await a.sync();
		writeFileSync(join(b.dir, 'Pasta.cook'), 'changed\n');
		await b.commit('Change', alice);
		await expect(b.sync()).rejects.toBeInstanceOf(GitError);
		expect(existsSync(join(b.dir, '.git', 'rebase-merge'))).toBe(false);
		expect(readFileSync(join(b.dir, 'Pasta.cook'), 'utf8')).toBe('changed\n');
	});
});

describe('GitRepo time limits', () => {
	// The fake ssh hangs; with `stall: 'receive'` it serves fetches and hangs only on a push.
	function slowRepo(dir: string, remote = 'ssh://git@example.invalid/recipes.git', stall = '*') {
		const script = `case "$1" in ${stall}) sleep 30;; *) eval "$1";; esac`;
		const env = { GIT_SSH_COMMAND: `sh -c '${script}'`, GIT_SSH_VARIANT: 'simple' };
		return new GitRepo({ dir, remote, branch: 'main', committer: alice, env, networkTimeoutMs: 500 });
	}

	it('waits 30 minutes for the network by default and lets git stop a stalled HTTP transfer', async () => {
		expect(NETWORK_TIMEOUT_MS).toBe(1_800_000);
		const repo = repoAt(join(root.dir, 'a'), null);
		await repo.init();
		const env = await repo.run(['-c', 'alias.env=!printenv GIT_HTTP_LOW_SPEED_LIMIT GIT_HTTP_LOW_SPEED_TIME', 'env']);
		expect(env).toBe('1000\n60\n');
	});

	it('stops a clone that takes too long', async () => {
		const started = Date.now();
		await expect(slowRepo(join(root.dir, 'a')).init()).rejects.toMatchObject({
			name: 'GitError',
			message: 'git clone took longer than 0.5 s',
			args: expect.arrayContaining(['clone'])
		});
		expect(Date.now() - started).toBeLessThan(5_000);
	});

	it('stops a fetch that takes too long', async () => {
		const dir = join(root.dir, 'a');
		mkdirSync(dir);
		writeFileSync(join(dir, 'Mine.cook'), 'mine\n');
		const repo = slowRepo(dir);
		await repo.init();
		await expect(repo.sync()).rejects.toMatchObject({
			message: 'git fetch took longer than 0.5 s',
			args: expect.arrayContaining(['fetch'])
		});
	});

	it('stops a push that takes too long', async () => {
		const remote = remoteWithRecipes(root.dir, { 'Pasta.cook': 'x\n' });
		const dir = join(root.dir, 'a');
		await repoAt(dir, remote).init();
		const repo = slowRepo(dir, `ssh://git@example.invalid${remote}`, '*receive-pack*');
		await repo.init();
		writeFileSync(join(dir, 'Soup.cook'), 'Boil @water.\n');
		await repo.commit('Add soup', alice);
		await expect(repo.sync()).rejects.toMatchObject({ message: 'git push took longer than 0.5 s', args: expect.arrayContaining(['push']) });
	});
});

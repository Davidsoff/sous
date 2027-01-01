import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';

// These tests put an imitation of bd first in the PATH, because CI has no bd.
let folder: string;
let clone: string;

beforeEach(() => {
	folder = mkdtempSync(path.join(tmpdir(), 'sous-beads-'));
	clone = path.join(folder, 'clone');
	mkdirSync(path.join(clone, '.beads'), { recursive: true });
});
afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

function imitateBd(script: string) {
	const file = path.join(folder, 'bd');
	writeFileSync(file, `#!/usr/bin/env bash\n${script}\n`);
	chmodSync(file, 0o755);
	return { ...process.env, PATH: `${folder}:${process.env['PATH'] ?? ''}`, CLAUDE_PROJECT_DIR: clone, FOLDER: folder };
}

test('the session start hook removes the Dolt remote and keeps the config file and the commit of a fresh clone', () => {
	const git = (...options: string[]) =>
		execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...options], { cwd: clone, encoding: 'utf8' });
	const config = 'sync:\n    remote: "git+https://example.com/sous.git"\n';
	writeFileSync(path.join(clone, '.beads/config.yaml'), config);
	git('init', '--quiet');
	git('add', '.');
	git('commit', '--quiet', '--message', 'Start');
	const start = git('rev-parse', 'HEAD');

	// bd 1.3.4 comments out sync.remote when it removes the remote, and commits the config file.
	const env = imitateBd(`case "$*" in
	'bootstrap --dry-run --json') echo '{"action": "jsonl-import"}' ;;
	'dolt remote remove origin')
		touch "$FOLDER/removed"
		sed -i.bak 's/^    remote:/    # remote:/' .beads/config.yaml && rm .beads/config.yaml.bak
		git -c user.name=bd -c user.email=bd@example.com commit --quiet --all --message 'bd: clear sync.remote' ;;
	'prime') echo primed ;;
esac`);
	const hook = spawnSync('bash', ['scripts/session-start.sh'], { env, encoding: 'utf8' });

	expect(hook.stdout).toBe('primed\n');
	expect(readFileSync(path.join(folder, 'removed'), 'utf8')).toBe('');
	expect(readFileSync(path.join(clone, '.beads/config.yaml'), 'utf8')).toBe(config);
	expect(git('rev-parse', 'HEAD')).toBe(start);
	expect(git('status', '--short')).toBe('');
});

test('the session start hook says how far the branch is behind main, and works without a remote', () => {
	const git = (...options: string[]) =>
		execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...options], { cwd: clone, encoding: 'utf8' });
	const commit = (message: string) => git('commit', '--quiet', '--allow-empty', '--message', message);
	const env = imitateBd(`[[ "$*" != prime ]] || echo primed`);
	const start = () => spawnSync('bash', ['scripts/session-start.sh'], { env, encoding: 'utf8' }).stdout;
	git('init', '--quiet', '--initial-branch', 'main');
	commit('Start');
	expect(start()).toBe('primed\n');

	const remote = path.join(folder, 'remote.git');
	execFileSync('git', ['clone', '--quiet', '--bare', clone, remote]);
	git('remote', 'add', 'origin', remote);
	expect(start()).toBe('primed\n');

	commit('Squash of the pull request');
	git('push', '--quiet', 'origin', 'main');
	git('checkout', '--quiet', '-b', 'work', 'HEAD~1');
	expect(start()).toBe(
		'origin/main has 1 commit(s) that this branch does not have. Merge origin/main before you start new work.\nprimed\n'
	);
});

test('bead.mjs prints the full text of a bead, and only the sections that it has', () => {
	const table = `| Seam | Covers |\n| --- | --- |\n| Module | ${'Review, ranking, '.repeat(20)}end |`;
	const bead = {
		id: 'sous-1',
		title: 'Fill the basket',
		status: 'open',
		issue_type: 'epic',
		priority: 2,
		labels: ['ready-for-agent'],
		description: table,
		dependents: [{ id: 'sous-1.1', title: 'Review', status: 'closed', dependency_type: 'parent-child' }],
		comments: [{ author: 'David', created_at: '2026-12-25', text: 'It works.' }]
	};
	writeFileSync(path.join(folder, 'bead.json'), JSON.stringify([bead]));
	const env = imitateBd('cat "$FOLDER/bead.json"');

	expect(execFileSync('node', ['scripts/bead.mjs', 'sous-1'], { env, encoding: 'utf8' })).toBe(
		[
			'# sous-1: Fill the basket',
			'epic, P2, open, ready-for-agent',
			`## Description\n\n${table}`,
			'## Needed by\n\n- sous-1.1 (parent-child, closed): Review',
			'## Comments\n\nDavid, 2026-12-25:\n\nIt works.\n'
		].join('\n\n')
	);
});

function runWithoutBeads(...ids: string[]) {
	const env = imitateBd('echo "Issue nope not found" >&2; exit 1');
	return spawnSync('node', ['scripts/bead.mjs', ...ids], { env, encoding: 'utf8' });
}

test('bead.mjs fails without an id and for an unknown bead', () => {
	expect(runWithoutBeads()).toMatchObject({ status: 2, stderr: 'Usage: node scripts/bead.mjs <id>...\n' });
	expect(runWithoutBeads('nope')).toMatchObject({ status: 1, stdout: '', stderr: 'Issue nope not found\n' });
});

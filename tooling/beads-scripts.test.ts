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

function startWithBeads(script: string) {
	const env = imitateBd(`echo "$*" >>"$FOLDER/calls"\n${script}\n[[ "$*" != prime ]] || echo primed`);
	const { stdout } = spawnSync('bash', ['scripts/session-start.sh'], { env, encoding: 'utf8' });
	return { stdout, calls: readFileSync(path.join(folder, 'calls'), 'utf8').trim().split('\n') };
}

test('the session start hook pulls the beads before it prints them', () => {
	expect(startWithBeads('')).toEqual({
		stdout: 'primed\n',
		calls: ['bootstrap --dry-run --json', 'bootstrap --yes', 'dolt pull', 'prime']
	});
});

test('the session start hook makes no database without the remote, because that database can never sync', () => {
	const { stdout, calls } = startWithBeads(`[[ "$*" != *--dry-run* ]] || echo '{"action": "jsonl-import"}'`);
	expect(stdout).toMatch(/^There is no beads database.*\n$/v);
	expect(calls).toEqual(['bootstrap --dry-run --json']);
});

test('the session start hook reports a failed pull and continues', () => {
	expect(startWithBeads('[[ "$*" != "dolt pull" ]] || exit 1').stdout).toMatch(/^The sync of the beads failed.*\nprimed\n$/v);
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

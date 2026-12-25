import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

// scripts/lock.sh is a shell script, so coverage and Stryker do not measure it.
let folder: string;
const started: ChildProcess[] = [];

beforeEach(() => {
	folder = mkdtempSync(path.join(tmpdir(), 'sous-lock-'));
});
afterEach(() => {
	for (const child of started.splice(0)) child.kill('SIGKILL');
	rmSync(folder, { recursive: true, force: true });
});

// Runs a shell command under a lock of its own, not under the lock of the machine.
function underLock(command: string, umask = '022') {
	const child = spawn('bash', ['-c', 'umask "$0"; exec bash scripts/lock.sh bash -c "$1"', umask, command], {
		env: { ...process.env, SOUS_LOCK_FILE: path.join(folder, 'lock'), DIR: folder },
		stdio: ['ignore', 'ignore', 'pipe']
	});
	child.stderr.setEncoding('utf8');
	started.push(child);
	return { child, waits: once(child.stderr, 'data'), closed: once(child, 'close') };
}
const hasFile = (name: string) => existsSync(path.join(folder, name));
// Holds the lock until the test writes the file "end".
const hold = 'touch "$DIR/held"; until [[ -e "$DIR/end" ]]; do sleep 0.02; done; exit 3';

test('a second command waits until the first one ends, and each keeps its exit code', async () => {
	const first = underLock(hold);
	await vi.waitUntil(() => hasFile('held'), 10_000);
	const second = underLock('[[ -e "$DIR/end" ]]');
	await expect(second.waits).resolves.toEqual([expect.stringContaining('Another command holds')]);
	writeFileSync(path.join(folder, 'end'), '');
	await expect(first.closed).resolves.toEqual([3, null]);
	await expect(second.closed).resolves.toEqual([0, null]);
});

test('a command that holds the lock can start another command under the lock', async () => {
	await expect(underLock('bash scripts/lock.sh touch "$DIR/inner"').closed).resolves.toEqual([0, null]);
	expect(hasFile('inner')).toBe(true);
});

test('a command that a signal stops does not keep the lock', async () => {
	const first = underLock(hold);
	await vi.waitUntil(() => hasFile('held'), 10_000);
	first.child.kill('SIGKILL');
	await first.closed;
	await expect(underLock('true').closed).resolves.toEqual([0, null]);
});

test('another user can open the lock file, and the command keeps its umask', async () => {
	await expect(underLock('[[ "$(umask)" == 0077 ]]', '077').closed).resolves.toEqual([0, null]);
	expect(statSync(path.join(folder, 'lock')).mode.toString(8)).toBe('100666');
});

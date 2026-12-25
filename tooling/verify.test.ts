import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { verify } from './verify';

const scripts = {
	build: 'vite build',
	check: 'svelte-kit sync && svelte-check && tsc',
	'check:strict': 'svelte-kit sync && svelte-check --strict',
	'check:watch': 'svelte-check --watch',
	'format:check': 'prettier --check .',
	lint: 'svelte-kit sync && eslint .',
	'lint:deps': 'depcruise src',
	test: 'vitest run',
	'test:mutation': 'stryker run'
};
const lightCommands = ['prettier --check .', 'eslint .', 'depcruise src', 'svelte-check && tsc', 'svelte-check --strict'];
const heavyCommands = ['exec bash scripts/lock.sh vitest run --coverage', 'exec bash scripts/lock.sh vite build'];

// Runs verify with commands that end only when the test ends them.
function start(packageScripts: Record<string, string>) {
	const running = new Map<string, (result: { code: number; output: string }) => void>();
	const lines: string[] = [];
	const failed = verify(
		packageScripts,
		async (command) => {
			const { promise, resolve } = Promise.withResolvers<{ code: number; output: string }>();
			running.set(command, resolve);
			return promise;
		},
		(line) => {
			lines.push(line);
		}
	);
	const end = async (command: string, code = 0, output = '') => {
		running.get(command)?.({ code, output });
		running.delete(command);
		await new Promise(setImmediate);
	};
	return { running, lines, failed, end };
}

test('one sync runs first, then the light steps 3 at a time, then the tests and the build one at a time under the lock', async () => {
	const { running, failed, end } = start(scripts);
	const seen = [running.keys().toArray()];
	for (const command of ['svelte-kit sync', ...lightCommands, ...heavyCommands]) {
		await end(command);
		seen.push(running.keys().toArray());
	}
	expect(seen).toEqual([
		['svelte-kit sync'],
		lightCommands.slice(0, 3),
		lightCommands.slice(1, 4),
		lightCommands.slice(2, 5),
		lightCommands.slice(3, 5),
		lightCommands.slice(4, 5),
		heavyCommands.slice(0, 1),
		heavyCommands.slice(1),
		[]
	]);
	await expect(failed).resolves.toEqual([]);
});

test('every step runs after a failure, and the last line names each step that failed', async () => {
	const { lines, failed, end } = start(scripts);
	const failures = new Map([
		['eslint .', 'a.ts: unused variable\n'],
		['exec bash scripts/lock.sh vitest run --coverage', '1 test failed\n']
	]);
	for (const command of ['svelte-kit sync', ...lightCommands, ...heavyCommands]) {
		await end(command, failures.has(command) ? 2 : 0, failures.get(command) ?? 'fine\n');
	}
	await expect(failed).resolves.toEqual(['lint', 'test']);
	const shown = lines.map((line) => line.replace(/\(\d+ s/v, '(N s'));
	expect(shown).toEqual([
		'ok    sync (N s)',
		'ok    format:check (N s)',
		'\na.ts: unused variable\n\nFAIL  lint (N s, exit code 2)',
		'ok    lint:deps (N s)',
		'ok    check (N s)',
		'ok    check:strict (N s)',
		'The tests and the build wait for the lock of this machine (scripts/lock.sh).',
		'\n1 test failed\n\nFAIL  test (N s, exit code 2)',
		'ok    build (N s)',
		'\nverify: 2 of 8 steps failed: lint, test.'
	]);
});

test('a run without a failure ends with the number of steps', async () => {
	const { lines, failed, end } = start(scripts);
	for (const command of ['svelte-kit sync', ...lightCommands, ...heavyCommands]) await end(command);
	await failed;
	expect(lines.at(-1)).toBe('\nverify: all 8 steps passed.');
});

test('verify stops if package.json has no script for a step', async () => {
	const others = Object.fromEntries(Object.entries(scripts).filter(([name]) => name !== 'test'));
	await expect(start(others).failed).rejects.toThrow('verify: package.json has no script named "test".');
});

test('CI runs each step of verify', async () => {
	const { scripts: real } = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };
	const steps: string[] = [];
	await verify(
		real,
		async () => ({ code: 0, output: '' }),
		(line) => {
			if (line.startsWith('ok ')) steps.push(line.split(/ +/v, 2)[1] ?? '');
		}
	);
	const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
	const inCi = new Set(workflow.matchAll(/npm (?:run )?(?<script>\S+)/gv).map(({ groups }) => groups?.['script']));
	expect(steps.filter((step) => step !== 'sync' && !inCi.has(step))).toEqual([]);
	expect(steps.length).toBeGreaterThan(20);
});

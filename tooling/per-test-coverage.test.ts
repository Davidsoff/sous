import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { PerTestCoverage } from './redundancy';

// This test runs Vitest in a child process with the per-test coverage provider and its setup file on a small project.

const SOURCE = `let calls = 0;

export function sign(value: number) {
	calls += 1;
	if (value < 0) return 'negative';
	return 'positive';
}

export function reset() {
	calls = 0;
}
`;

// The afterEach of the test file runs before the afterEach of the setup file, so the coverage of a test includes it.
const TESTS = `import { afterEach, describe, expect, test } from 'vitest';
import { reset, sign } from './sign';

afterEach(() => {
	reset();
});

describe('sign', () => {
	test('negative', () => {
		expect(sign(-1)).toBe('negative');
	});
	test('positive', () => {
		expect(sign(1)).toBe('positive');
	});
});

test('runs only the cleanup', () => {});
`;

let root: string;
let perTest: PerTestCoverage;

beforeAll(async () => {
	root = await mkdtemp(path.join(tmpdir(), 'sous-per-test-'));
	await mkdir(path.join(root, 'src'));
	await writeFile(path.join(root, 'src/sign.ts'), SOURCE);
	await writeFile(path.join(root, 'src/sign.test.ts'), TESTS);
	const config = {
		test: {
			coverage: {
				enabled: true,
				provider: 'custom',
				customProviderModule: path.resolve('tooling/per-test-coverage.ts'),
				include: ['src/**'],
				reporter: [],
				reportsDirectory: 'out'
			},
			setupFiles: [path.resolve('tooling/per-test-coverage.setup.ts')]
		}
	};
	await writeFile(path.join(root, 'vitest.config.mjs'), `export default ${JSON.stringify(config)};`);
	await promisify(execFile)(process.execPath, [path.resolve('node_modules/vitest/vitest.mjs'), 'run', '--root', root], { cwd: root });
	perTest = JSON.parse(await readFile(path.join(root, 'out/per-test.json'), 'utf8')) as PerTestCoverage;
}, 60_000);

afterAll(async () => {
	await rm(root, { recursive: true, force: true });
});

test('the coverage file lists the statements, functions and branches that each test covers', () => {
	// Statement 0 (let calls = 0) runs when the test file imports the module, before any test, so no test covers it.
	expect(perTest).toEqual({
		tests: [
			{
				file: 'src/sign.test.ts',
				name: 'sign > negative',
				covered: { 'src/sign.ts': { statements: [1, 2, 3, 5], functions: [0, 1], branches: { '0': [0] } } }
			},
			{
				file: 'src/sign.test.ts',
				name: 'sign > positive',
				covered: { 'src/sign.ts': { statements: [1, 2, 4, 5], functions: [0, 1], branches: { '0': [1] } } }
			},
			{
				file: 'src/sign.test.ts',
				name: 'runs only the cleanup',
				covered: { 'src/sign.ts': { statements: [5], functions: [1], branches: {} } }
			}
		]
	});
});

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
// The tests use a copy of this module (below). This import tells Vitest and Stryker that the tests belong to the module.
import './per-test-coverage';
import type { V8CoverageProvider } from '@vitest/coverage-v8/dist/provider.js';
import type { Profiler } from 'node:inspector';
import type { PerTestCoverage } from './redundancy';

// The provider and the coverage of this test run use the same V8 profiler, so the provider gets a fake session.
const inspector = vi.hoisted(() => ({ posts: [] as string[], takes: [] as unknown[][], taken: 0 }));
vi.mock('node:inspector/promises', () => {
	class Session {
		connect() {
			inspector.posts.push('connect');
		}
		disconnect() {
			inspector.posts.push('disconnect');
		}
		async post(method: string, parameters?: object) {
			inspector.posts.push(parameters === undefined ? method : `${method} ${JSON.stringify(parameters)}`);
			if (method !== 'Profiler.takePreciseCoverage') return {};
			inspector.taken += 1;
			return { result: inspector.takes.at(inspector.taken - 1) ?? [] };
		}
	}
	return { default: { Session } };
});

// In the per-test coverage run, the real provider has its recorder on the global object, and its setup file has loaded
// this module. So the test loads its own copy, which makes its own recorder.
vi.stubGlobal(Symbol.for('sous.per-test-coverage'), undefined);
const COPY = './per-test-coverage.ts?copy';
const { default: coverageModule, recordEachTest } = (await import(/* @vite-ignore */ COPY)) as typeof import('./per-test-coverage');

// The test runs the hooks that the setup file gives to Vitest.
type Run = Parameters<Parameters<typeof recordEachTest>[0]>[0];
const hooks = new Map<string, Run>();
recordEachTest(
	(run) => hooks.set('before', run),
	(run) => hooks.set('after', run)
);
type Task = Parameters<Run>[0]['task'];
const recorder = {
	reset: async () => hooks.get('before')?.({ task: { name: 'reset', file: { filepath: '' } } }),
	record: async (task: Task) => hooks.get('after')?.({ task })
};

let root: string;
beforeAll(async () => {
	root = await mkdtemp(path.join(tmpdir(), 'sous-per-test-'));
});
afterAll(async () => {
	vi.unstubAllGlobals();
	await rm(root, { recursive: true, force: true });
});

// A script with one function for each list of block counts.
function script(url: string, ...functions: number[][]): Profiler.ScriptCoverage {
	return {
		scriptId: '1',
		url,
		functions: functions.map((counts) => {
			return {
				functionName: '',
				ranges: counts.map((count) => ({ startOffset: 0, endOffset: 1, count })),
				isBlockCoverage: true
			};
		})
	};
}

const SIGN = 'file:///project/src/sign.ts';

async function written(file: unknown) {
	return JSON.parse(await readFile(String(file), 'utf8')) as unknown;
}

test('records the code that each test ran from its reset to its record, and writes the tests of each test file', async () => {
	await expect(recorder.reset()).rejects.toThrow('The per-test coverage provider did not start.');
	await coverageModule.startCoverage?.({ isolate: true, autoAttachSubprocess: false, reportsDirectory: root });
	expect(inspector.posts).toEqual(['connect', 'Profiler.enable', 'Profiler.startPreciseCoverage {"callCount":true,"detailed":true}']);

	// Only a file of the project that ran code is kept: not a Node.js module, a dependency or a file with no count.
	const ran = script(SIGN, [0], [0, 1]);
	const other = script('file:///project/src/other.ts', [1]);
	inspector.takes.push(
		[script(SIGN, [5])],
		[ran, script('node:fs', [1]), script('file:///project/node_modules/x/index.js', [1]), script('file:///project/src/idle.ts', [0], [0])],
		[],
		[script(SIGN, [3]), other]
	);
	const file = { filepath: '/project/src/sign.test.ts' };
	await recorder.reset();
	await recorder.record({ name: 'negative', suite: { name: 'sign' }, file });
	await recorder.reset();
	await recorder.record({ name: ' alone ', file });

	const moduleExecutionInfo = new Map([['/project/src/sign.ts', { startOffset: 185 }]]);
	expect(await written(await coverageModule.takeCoverage?.({ moduleExecutionInfo, coverageFilesDirectory: root }))).toEqual({
		result: [],
		tests: [
			{ file: file.filepath, name: 'sign > negative', result: [{ ...ran, startOffset: 185 }] },
			// A module with no execution info has offset 0.
			{
				file: file.filepath,
				name: 'alone',
				result: [
					{ ...script(SIGN, [3]), startOffset: 185 },
					{ ...other, startOffset: 0 }
				]
			}
		]
	});
	// The next file has only the tests that ran after the last take.
	inspector.takes.push([script(SIGN, [1])]);
	await recorder.record({ name: 'next', file });
	expect(await written(await coverageModule.takeCoverage?.({ coverageFilesDirectory: root }))).toEqual({
		result: [],
		tests: [{ file: file.filepath, name: 'next', result: [{ ...script(SIGN, [1]), startOffset: 0 }] }]
	});

	inspector.posts.length = 0;
	await coverageModule.stopCoverage?.({ isolate: true });
	expect(inspector.posts).toEqual(['Profiler.stopPreciseCoverage', 'Profiler.disable', 'disconnect']);
	await expect(recorder.reset()).rejects.toThrow('The per-test coverage provider did not start.');
	await coverageModule.stopCoverage?.({ isolate: true });
	expect(inspector.posts).toHaveLength(3);
});

test('the provider writes the statements, functions and branch locations that each test covers to per-test.json', async () => {
	const provider = (await coverageModule.getProvider()) as unknown as V8CoverageProvider;
	expect(provider.name).toBe('custom');
	const loc = { start: { line: 1, column: 0 }, end: { line: 1, column: 1 } };
	const branch = { type: 'if', loc, locations: [loc, loc], line: 1 };
	// The map of one test: statements 0 and 1, functions 0 and 1, and branches 0 and 1 with two locations each.
	type Counts = Record<number, number>;
	const converted = (s: Counts, f: Counts, b: Record<number, number[]>) => {
		const map = provider.createCoverageMap();
		map.addFileCoverage({
			path: '/project/src/sign.ts',
			statementMap: { 0: loc, 1: loc },
			fnMap: { 0: { name: 'a', decl: loc, loc, line: 1 }, 1: { name: 'b', decl: loc, loc, line: 1 } },
			branchMap: { 0: branch, 1: branch },
			s,
			f,
			b
		});
		return map;
	};
	const project = {};
	const environments: string[] = [];
	Object.assign(provider, {
		ctx: { config: { root: '/project' } },
		options: { reportsDirectory: path.join(root, 'reports/out') },
		async readCoverageFiles({ onFileRead, onFinished, onDebug }: Parameters<typeof provider.readCoverageFiles>[0]) {
			onDebug('nothing to print');
			expect(onDebug.enabled).toBe(false);
			onFileRead({ tests: [{ file: '/project/src/b.test.ts', name: 'negative', result: [script(SIGN, [1])] }] });
			onFileRead({ tests: [{ file: '/project/src/a.test.ts', name: 'idle', result: [script(SIGN, [2])] }] });
			await onFinished(project as never, 'ssr');
			// The second project reads no test: the tests of the first project are not converted again.
			await onFinished(project as never, 'web');
		},
		async convertCoverage(coverage: { result: Profiler.ScriptCoverage[] }, from: object, environment: string) {
			expect(from).toBe(project);
			environments.push(environment);
			return coverage.result.at(0)!.functions.at(0)!.ranges.at(0)!.count === 1
				? converted({ 0: 1, 1: 0 }, { 0: 0, 1: 2 }, { 0: [0, 1], 1: [0, 0] })
				: converted({ 0: 0, 1: 0 }, { 0: 0, 1: 0 }, { 0: [0, 0], 1: [0, 0] });
		}
	});

	const map = await provider.generateCoverage({ allTestsRun: true });
	expect(map.files()).toEqual([]);
	expect(environments).toEqual(['ssr', 'ssr']);
	expect(await written(path.join(root, 'reports/out/per-test.json'))).toEqual({
		tests: [
			{ file: 'src/a.test.ts', name: 'idle', covered: { 'src/sign.ts': { statements: [], functions: [], branches: {} } } },
			{ file: 'src/b.test.ts', name: 'negative', covered: { 'src/sign.ts': { statements: [0], functions: [1], branches: { 0: [1] } } } }
		]
	} satisfies PerTestCoverage);
});

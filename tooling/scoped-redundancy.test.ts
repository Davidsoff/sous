import type { schema } from '@stryker-mutator/api/core';
import { expect, test } from 'vitest';
import { combineReports, scopedRuns } from './scoped-redundancy';

// A small repository. The mutate list has the same form as the one in stryker.config.mjs.
const files = [
	'src/lib/server/errors.ts',
	'src/lib/server/errors.test.ts',
	'src/lib/server/import/errors.ts',
	'src/lib/server/import/index.ts',
	'src/lib/server/import/index.test.ts',
	'src/lib/server/import/types.ts',
	'src/lib/components/Card.svelte',
	'src/lib/components/Card.agent.svelte.test.ts',
	'src/lib/components/Card.ssr.test.ts',
	'src/lib/components/icon-paths.ts',
	'src/routes/plan/+page.ts',
	'src/routes/plan/page.svelte.test.ts',
	'src/routes/recipes/[...path]/+page.server.ts',
	'src/routes/recipes/[...path]/page.server.test.ts'
];
const mutate = ['src/lib/**/*.ts', '!src/lib/**/*.test.ts', '!src/lib/**/types.ts', 'src/routes/**/*.ts', '!src/routes/**/*.test.ts'];

test('a run has the files of the module of each named file, and Stryker reads each file as a glob', () => {
	const paths = ['src/lib/server/errors.ts', 'src/lib/server/import/types.ts', 'src/routes/recipes/[...path]/+page.server.ts'];
	expect(scopedRuns(paths, files, mutate)).toEqual({
		runs: [
			{
				module: 'src/lib/server/errors.*',
				tests: ['src/lib/server/errors.test.ts'],
				stryker: { mutate: ['src/lib/server/errors.ts'], testFiles: ['src/lib/server/errors.test.ts'] }
			},
			{
				module: 'src/lib/server/import/**',
				tests: ['src/lib/server/import/index.test.ts'],
				stryker: {
					mutate: ['src/lib/server/import/errors.ts', 'src/lib/server/import/index.ts'],
					testFiles: ['src/lib/server/import/index.test.ts']
				}
			},
			{
				module: 'src/routes/recipes/[...path]/*',
				tests: ['src/routes/recipes/[...path]/page.server.test.ts'],
				stryker: {
					mutate: ['src/routes/recipes/[[]...path[]]/+page.server.ts'],
					testFiles: ['src/routes/recipes/[[]...path[]]/page.server.test.ts']
				}
			}
		],
		untested: []
	});
});

test('a folder names each module with a file in it, and a module with no test file is left out', () => {
	// Stryker runs only the server tests (vitest.stryker.config.ts), so a module with no mutated file or no server test has no Stryker run.
	expect(scopedRuns(['src/lib/components/', 'src/routes/plan'], files, mutate)).toEqual({
		runs: [
			{
				module: 'src/lib/components/Card.*',
				tests: ['src/lib/components/Card.agent.svelte.test.ts', 'src/lib/components/Card.ssr.test.ts']
			},
			{ module: 'src/routes/plan/*', tests: ['src/routes/plan/page.svelte.test.ts'] }
		],
		untested: ['src/lib/components/icon-paths.*']
	});
});

test('a path that names no file of the repository is an error', () => {
	expect(() => scopedRuns(['src/lib/server/errors.ts', 'src/lib/server/error'], files, mutate)).toThrow(
		'src/lib/server/error is not a file or a folder of the repository.'
	);
});

// A Stryker report of one run with two tests. Each run numbers its tests from 0, so the same ID names a different test in each run.
function runReport(source: string, testFile: string): schema.MutationTestResult {
	return {
		schemaVersion: '2',
		thresholds: { high: 90, low: 80 },
		files: {
			[source]: {
				language: 'typescript',
				source: '',
				mutants: [
					{
						id: '0',
						mutatorName: 'BlockStatement',
						location: { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } },
						status: 'Killed',
						killedBy: ['1'],
						coveredBy: ['0', '1']
					},
					{
						id: '1',
						mutatorName: 'BlockStatement',
						location: { start: { line: 2, column: 1 }, end: { line: 2, column: 2 } },
						status: 'NoCoverage'
					}
				]
			}
		},
		testFiles: {
			[testFile]: {
				tests: [
					{ id: '0', name: 'reads' },
					{ id: '1', name: 'writes' }
				]
			}
		}
	};
}

test('the combined Stryker report has the files and tests of each run, with a test ID prefix per run', () => {
	const combined = combineReports([runReport('src/a.ts', 'src/a.test.ts'), runReport('src/b.ts', 'src/b.test.ts')]);
	expect(combined.testFiles).toEqual({
		'src/a.test.ts': {
			tests: [
				{ id: '0:0', name: 'reads' },
				{ id: '0:1', name: 'writes' }
			]
		},
		'src/b.test.ts': {
			tests: [
				{ id: '1:0', name: 'reads' },
				{ id: '1:1', name: 'writes' }
			]
		}
	});
	expect(Object.keys(combined.files)).toEqual(['src/a.ts', 'src/b.ts']);
	expect(combined.files).toMatchObject({
		'src/b.ts': {
			language: 'typescript',
			source: '',
			mutants: [
				{
					id: '0',
					mutatorName: 'BlockStatement',
					location: { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } },
					status: 'Killed',
					killedBy: ['1:1'],
					coveredBy: ['1:0', '1:1']
				},
				{
					id: '1',
					mutatorName: 'BlockStatement',
					location: { start: { line: 2, column: 1 }, end: { line: 2, column: 2 } },
					status: 'NoCoverage'
				}
			]
		}
	});
	// A report with no test files adds none.
	expect(combineReports([{ schemaVersion: '2', thresholds: { high: 90, low: 80 }, files: {} }])).toEqual({
		schemaVersion: '2',
		thresholds: { high: 80, low: 60 },
		files: {},
		testFiles: {}
	});
});

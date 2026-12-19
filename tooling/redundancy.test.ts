import type { schema } from '@stryker-mutator/api/core';
import { expect, test } from 'vitest';
import { analyse, type PerTestCoverage } from './redundancy';

// Stryker gives each test the ID "file#name".
const id = (test: string) => test.replace(' > ', '#');

// A small Stryker JSON report. Each entry of `killers` is one mutant and lists the tests that kill it ("file > name").
function strykerReport(testFiles: Record<string, string[]>, killers: string[][] = []): schema.MutationTestResult {
	return {
		schemaVersion: '2',
		thresholds: { high: 90, low: 80 },
		files: {
			'src/lib/sum.ts': {
				language: 'typescript',
				source: 'export const sum = (a, b) => a + b;',
				mutants: killers.map((killedBy, index) => {
					return {
						id: String(index + 1),
						mutatorName: 'ArithmeticOperator',
						location: { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } },
						...(killedBy.length > 0
							? { status: 'Killed' as const, killedBy: killedBy.map((test) => id(test)) }
							: { status: 'Survived' as const })
					};
				})
			}
		},
		testFiles: Object.fromEntries(
			Object.entries(testFiles).map(([file, names]) => [file, { tests: names.map((name) => ({ id: id(`${file} > ${name}`), name })) }])
		)
	};
}

test('an empty report has no tests to keep and no redundant tests', () => {
	expect(analyse({ stryker: { schemaVersion: '2', thresholds: { high: 90, low: 80 }, files: {} } })).toEqual({
		keep: [],
		redundant: [],
		text: 'Redundancy report: 0 tests, 0 to keep, 0 redundant. Redundant tests with no fact: 0.\n'
	});
});

test('the only test that kills a mutant is kept, and a redundant test names each kept test that kills one of its mutants', () => {
	const stryker = strykerReport({ 'src/lib/b.test.ts': ['adds one', 'adds both'], 'src/lib/a.test.ts': ['adds two'] }, [
		['src/lib/b.test.ts > adds one', 'src/lib/b.test.ts > adds both'],
		['src/lib/a.test.ts > adds two', 'src/lib/b.test.ts > adds both'],
		['src/lib/b.test.ts > adds one'],
		['src/lib/a.test.ts > adds two']
	]);
	const addsTwo = { file: 'src/lib/a.test.ts', name: 'adds two' };
	const addsOne = { file: 'src/lib/b.test.ts', name: 'adds one' };
	expect(analyse({ stryker })).toMatchObject({
		keep: [addsTwo, addsOne],
		redundant: [{ file: 'src/lib/b.test.ts', name: 'adds both', coveredBy: [addsTwo, addsOne] }]
	});
});

test('of two tests that kill the same mutants, the report keeps the first one and no test that kills fewer', () => {
	const stryker = strykerReport({ 'src/lib/b.test.ts': ['adds zero'], 'src/lib/a.test.ts': ['adds', 'adds again'] }, [
		['src/lib/a.test.ts > adds', 'src/lib/a.test.ts > adds again'],
		['src/lib/b.test.ts > adds zero', 'src/lib/a.test.ts > adds', 'src/lib/a.test.ts > adds again']
	]);
	const adds = { file: 'src/lib/a.test.ts', name: 'adds' };
	expect(analyse({ stryker })).toMatchObject({
		keep: [adds],
		redundant: [
			{ file: 'src/lib/a.test.ts', name: 'adds again', coveredBy: [adds] },
			{ file: 'src/lib/b.test.ts', name: 'adds zero', coveredBy: [adds] }
		]
	});
});

test('an agent test is kept when other tests kill all its mutants', () => {
	// "adds" and "adds zero" kill all the mutants of the agent test. "adds zero" kills only mutants of the agent test.
	const stryker = strykerReport({ 'src/lib/sum.test.ts': ['adds', 'adds zero'], 'src/lib/sum.agent.svelte.test.ts': ['adds'] }, [
		['src/lib/sum.test.ts > adds', 'src/lib/sum.agent.svelte.test.ts > adds'],
		['src/lib/sum.test.ts > adds'],
		['src/lib/sum.test.ts > adds zero', 'src/lib/sum.agent.svelte.test.ts > adds']
	]);
	const agent = { file: 'src/lib/sum.agent.svelte.test.ts', name: 'adds' };
	expect(analyse({ stryker })).toMatchObject({
		keep: [agent, { file: 'src/lib/sum.test.ts', name: 'adds' }],
		redundant: [{ file: 'src/lib/sum.test.ts', name: 'adds zero', coveredBy: [agent] }]
	});
});

test('analyse fails when a killer is not in the test files of the report', () => {
	const stryker = strykerReport({}, [['src/lib/sum.test.ts > adds']]);
	expect(() => analyse({ stryker })).toThrow(
		'The Stryker report names the test "src/lib/sum.test.ts#adds" as the killer of mutant 1 in src/lib/sum.ts, but its test files do not list this test.'
	);
});

type Covered = PerTestCoverage['tests'][number]['covered'][string];

// One test of a per-test coverage file: the test ("file > name") covers these locations of one source file.
function covers(test: string, source: string, covered: Partial<Covered>): PerTestCoverage['tests'][number] {
	const [file = '', name = ''] = test.split(' > ', 2);
	return { file, name, covered: { [source]: { statements: [], functions: [], branches: {}, ...covered } } };
}

test('a client test that adds only the coverage of a Svelte branch is kept', () => {
	const source = 'src/lib/components/Card.svelte';
	const coverage = {
		tests: [
			covers('src/lib/components/Card.svelte.test.ts > shows the title', source, { statements: [0], branches: { '0': [0] } }),
			covers('src/lib/components/Card.svelte.test.ts > shows no title', source, { statements: [0], branches: { '0': [1] } }),
			covers('src/lib/components/Card.svelte.test.ts > shows the title again', source, { statements: [0], branches: { '0': [0] } })
		]
	};
	const shows = { file: 'src/lib/components/Card.svelte.test.ts', name: 'shows the title' };
	expect(analyse({ stryker: strykerReport({}), coverage })).toMatchObject({
		keep: [{ file: 'src/lib/components/Card.svelte.test.ts', name: 'shows no title' }, shows],
		redundant: [{ file: 'src/lib/components/Card.svelte.test.ts', name: 'shows the title again', coveredBy: [shows] }]
	});
});

test('the text names each redundant test, the number of its facts by kind, and the fewest kept tests that have them all', () => {
	// The last mutant survives: no test kills it.
	const stryker = strykerReport(
		{ 'src/lib/sum.test.ts': ['adds', 'adds zero', 'adds one', 'reads the config'], 'src/lib/sum2.test.ts': ['adds'] },
		[
			['src/lib/sum.test.ts > adds', 'src/lib/sum.test.ts > adds zero', 'src/lib/sum2.test.ts > adds'],
			['src/lib/sum.test.ts > adds', 'src/lib/sum.test.ts > adds zero', 'src/lib/sum.test.ts > adds one'],
			['src/lib/sum2.test.ts > adds'],
			[]
		]
	);
	const coverage = {
		tests: [
			covers('src/lib/sum.test.ts > adds', 'src/lib/sum.ts', { statements: [0], functions: [0], branches: { '0': [0] } }),
			covers('src/lib/sum.test.ts > adds zero', 'src/lib/sum.ts', { statements: [0], functions: [0], branches: { '0': [1] } }),
			covers('src/lib/sum2.test.ts > adds', 'src/lib/sum.ts', { statements: [0], functions: [0], branches: { '0': [1] } })
		]
	};
	expect(analyse({ stryker, coverage }).text).toBe(
		[
			'Redundancy report: 5 tests, 2 to keep, 3 redundant. Redundant tests with no fact: 1.',
			'',
			'src/lib/sum.test.ts > adds one',
			'  Kept tests have all its facts (kills: 1): src/lib/sum.test.ts > adds',
			'src/lib/sum.test.ts > adds zero',
			'  Kept tests have all its facts (kills: 2, statements: 1, functions: 1, branches: 1): src/lib/sum.test.ts > adds; src/lib/sum2.test.ts > adds',
			'src/lib/sum.test.ts > reads the config',
			'  It kills no mutant and covers no measured code. Check what it tests before you delete it.',
			''
		].join('\n')
	);
});

test('an agent test that adds no fact is kept, and its coverage counts for the other tests', () => {
	const source = 'src/lib/components/Card.svelte';
	const coverage = {
		tests: [
			covers('src/lib/components/Card.svelte.test.ts > shows the title', source, { statements: [0, 1], branches: { '0': [0] } }),
			covers('src/lib/components/Card.svelte.test.ts > renders', source, { statements: [0] }),
			covers('src/lib/components/Card.agent.svelte.test.ts > labels the card', source, { statements: [0] })
		]
	};
	const agent = { file: 'src/lib/components/Card.agent.svelte.test.ts', name: 'labels the card' };
	// Without a Stryker report, the report has only the coverage facts. This is the report for the client tests of one area.
	expect(analyse({ coverage })).toMatchObject({
		keep: [agent, { file: 'src/lib/components/Card.svelte.test.ts', name: 'shows the title' }],
		redundant: [{ file: 'src/lib/components/Card.svelte.test.ts', name: 'renders', coveredBy: [agent] }]
	});
});

test('the facts of a test in both reports add up', () => {
	const stryker = strykerReport({ 'src/lib/sum.test.ts': ['adds', 'adds again'] }, [
		['src/lib/sum.test.ts > adds', 'src/lib/sum.test.ts > adds again']
	]);
	const coverage = { tests: [covers('src/lib/sum.test.ts > adds again', 'src/lib/sum.ts', { functions: [0] })] };
	const addsAgain = { file: 'src/lib/sum.test.ts', name: 'adds again' };
	expect(analyse({ stryker, coverage })).toMatchObject({
		keep: [addsAgain],
		redundant: [{ file: 'src/lib/sum.test.ts', name: 'adds', coveredBy: [addsAgain] }]
	});
});

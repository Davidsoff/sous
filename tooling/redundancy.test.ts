import type { schema } from '@stryker-mutator/api/core';
import { expect, test } from 'vitest';
import { analyse, type PerTestCoverage } from './redundancy';

// Stryker gives each test the ID "file#name".
const id = (test: string) => test.replace(' > ', '#');

// A small Stryker JSON report. `mutants` maps a source file to its mutants. Each mutant lists the tests that kill it ("file > name").
function strykerReport(testFiles: Record<string, string[]>, mutants: Record<string, string[][]> = {}): schema.MutationTestResult {
	let count = 0;
	const mutant = (killedBy: string[]) => {
		count += 1;
		return {
			id: String(count),
			mutatorName: 'ArithmeticOperator',
			location: { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } },
			...(killedBy.length > 0 ? { status: 'Killed' as const, killedBy: killedBy.map((test) => id(test)) } : { status: 'Survived' as const })
		};
	};
	function sourceFile(killers: string[][]) {
		return { language: 'typescript', source: '', mutants: killers.map((killedBy) => mutant(killedBy)) };
	}
	return {
		schemaVersion: '2',
		thresholds: { high: 90, low: 80 },
		files: Object.fromEntries(Object.entries(mutants).map(([source, killers]) => [source, sourceFile(killers)])),
		testFiles: Object.fromEntries(
			Object.entries(testFiles).map(([file, names]) => [file, { tests: names.map((name) => ({ id: id(`${file} > ${name}`), name })) }])
		)
	};
}

test('an empty report has no tests to keep and no redundant tests', () => {
	expect(analyse({ stryker: { schemaVersion: '2', thresholds: { high: 90, low: 80 }, files: {} } })).toEqual({
		keep: [],
		redundant: [],
		unmeasured: [],
		text: 'Redundancy report: 0 tests, 0 to keep, 0 redundant, 0 with no measured code in its module. Redundant tests with no fact: 0.\n'
	});
});

test('the report keeps the fewest tests that have all the facts, and every agent test, also one with no fact', () => {
	// The only test that kills a mutant is kept, and a redundant test names each kept test that kills one of its mutants.
	{
		// The tests of one module can be in more than one test file.
		const stryker = strykerReport(
			{ 'src/lib/sum.test.ts': ['adds one', 'adds both'], 'src/lib/sum.large.test.ts': ['adds two'] },
			{
				'src/lib/sum.ts': [
					['src/lib/sum.test.ts > adds one', 'src/lib/sum.test.ts > adds both'],
					['src/lib/sum.large.test.ts > adds two', 'src/lib/sum.test.ts > adds both'],
					['src/lib/sum.test.ts > adds one'],
					['src/lib/sum.large.test.ts > adds two']
				]
			}
		);
		const addsTwo = { file: 'src/lib/sum.large.test.ts', name: 'adds two' };
		const addsOne = { file: 'src/lib/sum.test.ts', name: 'adds one' };
		expect(analyse({ stryker })).toMatchObject({
			keep: [addsTwo, addsOne],
			redundant: [{ file: 'src/lib/sum.test.ts', name: 'adds both', coveredBy: [addsTwo, addsOne] }]
		});
	}
	// Of two tests that kill the same mutants, the report keeps the first one and no test that kills fewer.
	{
		const stryker = strykerReport(
			{ 'src/lib/sum.zero.test.ts': ['adds zero'], 'src/lib/sum.test.ts': ['adds', 'adds again'] },
			{
				'src/lib/sum.ts': [
					['src/lib/sum.test.ts > adds', 'src/lib/sum.test.ts > adds again'],
					['src/lib/sum.zero.test.ts > adds zero', 'src/lib/sum.test.ts > adds', 'src/lib/sum.test.ts > adds again']
				]
			}
		);
		const adds = { file: 'src/lib/sum.test.ts', name: 'adds' };
		expect(analyse({ stryker })).toMatchObject({
			keep: [adds],
			redundant: [
				{ file: 'src/lib/sum.test.ts', name: 'adds again', coveredBy: [adds] },
				{ file: 'src/lib/sum.zero.test.ts', name: 'adds zero', coveredBy: [adds] }
			]
		});
	}
	// An agent test is kept when other tests kill all its mutants.
	{
		// "adds" and "adds zero" kill all the mutants of the agent test. "adds zero" kills only mutants of the agent test.
		const stryker = strykerReport(
			{ 'src/lib/sum.test.ts': ['adds', 'adds zero'], 'src/lib/sum.agent.svelte.test.ts': ['adds'] },
			{
				'src/lib/sum.ts': [
					['src/lib/sum.test.ts > adds', 'src/lib/sum.agent.svelte.test.ts > adds'],
					['src/lib/sum.test.ts > adds'],
					['src/lib/sum.test.ts > adds zero', 'src/lib/sum.agent.svelte.test.ts > adds']
				]
			}
		);
		const agent = { file: 'src/lib/sum.agent.svelte.test.ts', name: 'adds' };
		expect(analyse({ stryker })).toMatchObject({
			keep: [agent, { file: 'src/lib/sum.test.ts', name: 'adds' }],
			redundant: [{ file: 'src/lib/sum.test.ts', name: 'adds zero', coveredBy: [agent] }]
		});
	}
	// An agent test that adds no fact is kept, and its coverage counts for the other tests.
	{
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
	}
});

test('analyse fails when a killer is not in the test files of the report', () => {
	const stryker = strykerReport({}, { 'src/lib/sum.ts': [['src/lib/sum.test.ts > adds']] });
	expect(() => analyse({ stryker })).toThrow(
		'The Stryker report names the test "src/lib/sum.test.ts#adds" as the killer of mutant 1 in src/lib/sum.ts, but its test files do not list this test.'
	);
});

test('a kill counts only for the tests of the module that holds the mutant, so a consumer test does not make the module test redundant', () => {
	// The plan test also kills both mutants of sum.ts, but sum.ts is not in the plan module.
	const stryker = strykerReport(
		{ 'src/lib/plan.test.ts': ['plans a week'], 'src/lib/sum.test.ts': ['adds'] },
		{
			'src/lib/sum.ts': [
				['src/lib/plan.test.ts > plans a week', 'src/lib/sum.test.ts > adds'],
				['src/lib/plan.test.ts > plans a week', 'src/lib/sum.test.ts > adds']
			],
			'src/lib/plan.ts': [['src/lib/plan.test.ts > plans a week']]
		}
	);
	expect(analyse({ stryker })).toMatchObject({
		keep: [
			{ file: 'src/lib/plan.test.ts', name: 'plans a week' },
			{ file: 'src/lib/sum.test.ts', name: 'adds' }
		],
		redundant: []
	});
});

type Covered = PerTestCoverage['tests'][number]['covered'][string];

// One test of a per-test coverage file: the test ("file > name") covers these locations of one source file.
function covers(test: string, source: string, covered: Partial<Covered>): PerTestCoverage['tests'][number] {
	const [file = '', name = ''] = test.split(' > ', 2);
	return { file, name, covered: { [source]: { statements: [], functions: [], branches: {}, ...covered } } };
}

// One test that covers statement 0 of each source file.
function coversEach(test: string, sources: string[]): PerTestCoverage['tests'][number] {
	const [file = '', name = ''] = test.split(' > ', 2);
	return { file, name, covered: Object.fromEntries(sources.map((source) => [source, { statements: [0], functions: [], branches: {} }])) };
}

test('the files of a folder with an index file are one module, and a folder with an index file inside it is a module of its own', () => {
	const shopping = 'src/lib/server/shopping/';
	const coverage = {
		tests: [
			coversEach(`${shopping}index.test.ts > lists the items`, [
				`${shopping}items.ts`,
				`${shopping}aisles/sort.ts`,
				`${shopping}needs/sum.ts`
			]),
			coversEach(`${shopping}items.test.ts > lists one item`, [`${shopping}items.ts`]),
			coversEach(`${shopping}needs/index.test.ts > sums the needs`, [`${shopping}needs/sum.ts`])
		]
	};
	const lists = { file: `${shopping}index.test.ts`, name: 'lists the items' };
	expect(analyse({ coverage })).toMatchObject({
		keep: [lists, { file: `${shopping}needs/index.test.ts`, name: 'sums the needs' }],
		redundant: [{ file: `${shopping}items.test.ts`, name: 'lists one item', coveredBy: [lists] }]
	});
});

test('the files of one route folder are one module, without the route folders inside it', () => {
	const recipe = 'src/routes/recipes/[...path]/';
	const coverage = {
		tests: [
			coversEach(`${recipe}page.svelte.test.ts > shows the recipe`, [`${recipe}+page.svelte`, `${recipe}PlanDialog.svelte`]),
			coversEach('src/routes/page.svelte.test.ts > shows the library', [`${recipe}PlanDialog.svelte`]),
			coversEach('src/routes/layout.svelte.test.ts > shows the menu', ['src/routes/+layout.svelte'])
		]
	};
	expect(analyse({ coverage }).text).toBe(
		[
			'Redundancy report: 3 tests, 2 to keep, 1 redundant, 0 with no measured code in its module. Redundant tests with no fact: 1.',
			'',
			'src/routes/page.svelte.test.ts > shows the library',
			'  It kills no mutant and covers no measured code in its module src/routes/*. Check what it tests before you delete it.',
			''
		].join('\n')
	);
});

test('the facts of a test in both reports add up, and the text names each redundant test, its module, its facts by kind and the fewest kept tests that have them all', () => {
	// The facts of a test in both reports add up.
	{
		const stryker = strykerReport(
			{ 'src/lib/sum.test.ts': ['adds', 'adds again'] },
			{ 'src/lib/sum.ts': [['src/lib/sum.test.ts > adds', 'src/lib/sum.test.ts > adds again']] }
		);
		const coverage = { tests: [covers('src/lib/sum.test.ts > adds again', 'src/lib/sum.ts', { functions: [0] })] };
		const addsAgain = { file: 'src/lib/sum.test.ts', name: 'adds again' };
		expect(analyse({ stryker, coverage })).toMatchObject({
			keep: [addsAgain],
			redundant: [{ file: 'src/lib/sum.test.ts', name: 'adds', coveredBy: [addsAgain] }]
		});
	}
	// The last mutant survives: no test kills it.
	const stryker = strykerReport(
		{ 'src/lib/sum.test.ts': ['adds', 'adds zero', 'adds one', 'reads the config'], 'src/lib/sum.with-zero.test.ts': ['adds'] },
		{
			'src/lib/sum.ts': [
				['src/lib/sum.test.ts > adds', 'src/lib/sum.test.ts > adds zero', 'src/lib/sum.with-zero.test.ts > adds'],
				['src/lib/sum.test.ts > adds', 'src/lib/sum.test.ts > adds zero', 'src/lib/sum.test.ts > adds one'],
				['src/lib/sum.with-zero.test.ts > adds'],
				[]
			]
		}
	);
	const coverage = {
		tests: [
			covers('src/lib/sum.test.ts > adds', 'src/lib/sum.ts', { statements: [0], functions: [0], branches: { '0': [0] } }),
			covers('src/lib/sum.test.ts > adds zero', 'src/lib/sum.ts', { statements: [0], functions: [0], branches: { '0': [1] } }),
			covers('src/lib/sum.with-zero.test.ts > adds', 'src/lib/sum.ts', { statements: [0], functions: [0], branches: { '0': [1] } })
		]
	};
	expect(analyse({ stryker, coverage }).text).toBe(
		[
			'Redundancy report: 5 tests, 2 to keep, 3 redundant, 0 with no measured code in its module. Redundant tests with no fact: 1.',
			'',
			'src/lib/sum.test.ts > adds one',
			'  Kept tests of its module src/lib/sum.* have all its facts (kills: 1): src/lib/sum.test.ts > adds',
			'src/lib/sum.test.ts > adds zero',
			'  Kept tests of its module src/lib/sum.* have all its facts (kills: 2, statements: 1, functions: 1, branches: 1): src/lib/sum.test.ts > adds; src/lib/sum.with-zero.test.ts > adds',
			'src/lib/sum.test.ts > reads the config',
			'  It kills no mutant and covers no measured code in its module src/lib/sum.*. Check what it tests before you delete it.',
			''
		].join('\n')
	);
});

test('a client test that adds only a Svelte branch is kept, and a server-render test is kept with no fact, because coverage measures only the client build', () => {
	// A client test that adds only the coverage of a Svelte branch.
	{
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
	}
	// A server-render test.
	{
		const page = 'src/routes/import/+page.svelte';
		const coverage = {
			tests: [
				covers('src/routes/import/page.svelte.test.ts > fills in a shared address', page, { statements: [0] }),
				{ file: 'src/routes/import/page.ssr.test.ts', name: 'puts a shared address in the server-rendered field', covered: {} }
			]
		};
		expect(analyse({ coverage })).toMatchObject({
			keep: [
				{ file: 'src/routes/import/page.ssr.test.ts', name: 'puts a shared address in the server-rendered field' },
				{ file: 'src/routes/import/page.svelte.test.ts', name: 'fills in a shared address' }
			],
			redundant: []
		});
	}
});

test('a test whose module has no measured code is neither kept nor redundant, because no report can give it a fact', () => {
	// src/manifest.test.ts checks static files. No report names a source file of its module src/manifest.*.
	const stryker = strykerReport(
		{ 'src/lib/sum.test.ts': ['adds', 'adds again'], 'src/manifest.test.ts': ['names the app'] },
		{ 'src/lib/sum.ts': [['src/lib/sum.test.ts > adds', 'src/lib/sum.test.ts > adds again']] }
	);
	const coverage = { tests: [covers('src/manifest.test.ts > names the app', 'src/lib/sum.ts', { statements: [0] })] };
	expect(analyse({ stryker, coverage })).toEqual({
		keep: [{ file: 'src/lib/sum.test.ts', name: 'adds' }],
		redundant: [{ file: 'src/lib/sum.test.ts', name: 'adds again', coveredBy: [{ file: 'src/lib/sum.test.ts', name: 'adds' }] }],
		unmeasured: [{ file: 'src/manifest.test.ts', name: 'names the app' }],
		text: [
			'Redundancy report: 3 tests, 1 to keep, 1 redundant, 1 with no measured code in its module. Redundant tests with no fact: 0.',
			'',
			'src/lib/sum.test.ts > adds again',
			'  Kept tests of its module src/lib/sum.* have all its facts (kills: 1): src/lib/sum.test.ts > adds',
			'src/manifest.test.ts > names the app',
			'  Its module src/manifest.* has no measured code (no mutant and no covered code), so no report can check it. Keep it.',
			''
		].join('\n')
	});
});

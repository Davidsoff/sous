import type { schema } from '@stryker-mutator/api/core';

interface TestName {
	file: string;
	name: string;
}

interface RedundantTest extends TestName {
	// The fewest kept tests that together have all the facts of the redundant test.
	coveredBy: TestName[];
}

export interface RedundancyReport {
	keep: TestName[];
	redundant: RedundantTest[];
	text: string;
}

// The coverage of each test, from vitest.per-test-coverage.config.ts. The numbers are the IDs of the istanbul
// statement, function and branch maps of each source file; a branch lists its covered locations.
export interface PerTestCoverage {
	tests: {
		file: string;
		name: string;
		covered: Record<string, { statements: number[]; functions: number[]; branches: Record<string, number[]> }>;
	}[];
}

// One raw report per source. Each source becomes facts on the same tests. A missing source adds no fact.
export interface ReportSources {
	stryker?: schema.MutationTestResult;
	coverage?: PerTestCoverage;
}

interface TestFacts extends TestName {
	facts: Set<string>;
}

type Tests = Map<string, TestFacts>;

// Each source adds facts to the same test objects. The key of a test is its file and its full name.
function testFacts(tests: Tests, file: string, name: string) {
	const key = `${file} > ${name}`;
	const test = tests.get(key) ?? { file, name, facts: new Set<string>() };
	tests.set(key, test);
	return test;
}

function coveredFacts(source: string, { statements, functions, branches }: PerTestCoverage['tests'][number]['covered'][string]) {
	return [
		...statements.map((id) => `covers statement ${String(id)} in ${source}`),
		...functions.map((id) => `covers function ${String(id)} in ${source}`),
		...Object.entries(branches).flatMap(([id, locations]) =>
			locations.map((location) => `covers branch ${id}.${String(location)} in ${source}`)
		)
	];
}

function coverageFacts(tests: Tests, coverage: PerTestCoverage) {
	for (const { file, name, covered } of coverage.tests) {
		const { facts } = testFacts(tests, file, name);
		for (const [source, locations] of Object.entries(covered)) for (const fact of coveredFacts(source, locations)) facts.add(fact);
	}
}

function strykerFacts(tests: Tests, report: schema.MutationTestResult) {
	const byId = new Map<string, TestFacts>();
	const testFiles = Object.entries(report.testFiles ?? {});
	for (const [file, { tests: fileTests }] of testFiles) {
		for (const { id, name } of fileTests) byId.set(id, testFacts(tests, file, name));
	}
	for (const [file, { mutants }] of Object.entries(report.files)) {
		for (const { id, killedBy = [] } of mutants) {
			for (const testId of killedBy) {
				const test = byId.get(testId);
				if (test === undefined) {
					throw new Error(
						`The Stryker report names the test "${testId}" as the killer of mutant ${id} in ${file}, but its test files do not list this test.`
					);
				}
				test.facts.add(`kills mutant ${id} in ${file}`);
			}
		}
	}
}

// Agent tests check agent labels that no fact shows, so the report always keeps them.
const isAgentTest = (test: TestName) => test.file.endsWith('.agent.svelte.test.ts');

// Greedy set cover: add the test with the most new facts until no test adds a fact. On a tie, the first test wins.
function cover<Test extends TestFacts>(tests: Test[], keep = new Set<Test>()): Set<Test> {
	const covered = new Set(keep.values().flatMap((test) => test.facts));
	const gain = (test: Test) => test.facts.difference(covered).size;
	for (;;) {
		let best: Test | undefined;
		for (const test of tests) if (gain(test) > (best === undefined ? 0 : gain(best))) best = test;
		if (best === undefined) return keep;
		keep.add(best);
		for (const fact of best.facts) covered.add(fact);
	}
}

// The fewest kept tests that together have all the facts of a redundant test.
function coveredBy(test: TestFacts, keep: TestFacts[]): TestFacts[] {
	const shared = keep.map((other) => ({ ...other, facts: other.facts.intersection(test.facts), other }));
	return cover(shared)
		.values()
		.map((found) => found.other)
		.toArray()
		.toSorted(byFileAndName);
}

const name = (test: TestName): TestName => ({ file: test.file, name: test.name });
const label = (test: TestName) => `${test.file} > ${test.name}`;
const byFileAndName = (a: TestName, b: TestName) => a.file.localeCompare(b.file) || a.name.localeCompare(b.name);

const KINDS = [
	['kills', 'kills mutant '],
	['statements', 'covers statement '],
	['functions', 'covers function '],
	['branches', 'covers branch ']
] as const;

// For example "kills: 2, branches: 1". A kind with no fact is left out.
function countByKind(facts: Set<string>) {
	const count = (prefix: string) => facts.values().reduce((sum, fact) => sum + Number(fact.startsWith(prefix)), 0);
	return KINDS.map(([kind, prefix]) => ({ kind, count: count(prefix) }))
		.filter(({ count }) => count > 0)
		.map(({ kind, count }) => `${kind}: ${String(count)}`)
		.join(', ');
}

function format(tests: TestFacts[], keep: TestFacts[], redundant: TestFacts[], coveredBy: (test: TestFacts) => TestFacts[]) {
	const noFact = redundant.filter((test) => test.facts.size === 0).length;
	const count = (items: unknown[]) => String(items.length);
	const reasons = redundant.flatMap((test) => {
		const reason =
			test.facts.size === 0
				? '  It kills no mutant and covers no measured code. Check what it tests before you delete it.'
				: `  Kept tests have all its facts (${countByKind(test.facts)}): ${coveredBy(test)
						.map((other) => label(other))
						.join('; ')}`;
		return [label(test), reason];
	});
	return [
		`Redundancy report: ${count(tests)} tests, ${count(keep)} to keep, ${count(redundant)} redundant. Redundant tests with no fact: ${String(noFact)}.`,
		...(redundant.length > 0 ? [''] : []),
		...reasons,
		''
	].join('\n');
}

export function analyse(sources: ReportSources): RedundancyReport {
	const byKey: Tests = new Map();
	if (sources.stryker !== undefined) strykerFacts(byKey, sources.stryker);
	if (sources.coverage !== undefined) coverageFacts(byKey, sources.coverage);
	const tests = byKey.values().toArray();
	const kept = cover(tests, new Set(tests.filter((test) => isAgentTest(test))));
	const keep = tests.filter((test) => kept.has(test)).toSorted(byFileAndName);
	const redundant = tests.filter((test) => !kept.has(test)).toSorted(byFileAndName);
	const coveredByKept = (test: TestFacts) => coveredBy(test, keep);
	return {
		keep: keep.map((test) => name(test)),
		redundant: redundant.map((test) => ({ ...name(test), coveredBy: coveredByKept(test).map((other) => name(other)) })),
		text: format(tests, keep, redundant, coveredByKept)
	};
}

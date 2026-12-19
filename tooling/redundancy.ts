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
	// The tests of a module with no mutant and no covered code, for example a test of a static file. No report can check them.
	unmeasured: TestName[];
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

// The module of a source or test file, by "Test each module through its interface" in CODING_STANDARDS.md.
// A fact about a source file counts only for the tests of its module, so a consumer test cannot make them redundant.
type ModuleOf = (file: string) => string;

const folderOf = (file: string) => file.slice(0, file.lastIndexOf('/') + 1);
// "quantity" for quantity.ts, quantity.test.ts and quantity.fallback.test.ts; "Card" for Card.agent.svelte.test.ts.
const stemOf = (file: string) => file.slice(folderOf(file).length).split('.', 1)[0];

// A folder module is a folder where the reports name an index.ts or an index.test.ts.
function modules(files: string[]): ModuleOf {
	const folders = files
		.filter((file) => stemOf(file) === 'index')
		.map((file) => folderOf(file))
		.toSorted((a, b) => b.length - a.length);
	return (file) => {
		// A SvelteKit route folder is one module: the route files, the components next to them and their tests.
		if (file.startsWith('src/routes/')) return `${folderOf(file)}*`;
		// A folder module also holds its subfolders, except a subfolder that is a folder module of its own.
		const folder = folders.find((candidate) => file.startsWith(candidate));
		// Any other module is the files that have the same name before the first dot.
		return folder === undefined ? `${folderOf(file)}${stemOf(file)}.*` : `${folder}**`;
	};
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

function coverageFacts(tests: Tests, coverage: PerTestCoverage, moduleOf: ModuleOf) {
	for (const { file, name, covered } of coverage.tests) {
		const { facts } = testFacts(tests, file, name);
		for (const [source, locations] of Object.entries(covered)) {
			if (moduleOf(source) === moduleOf(file)) for (const fact of coveredFacts(source, locations)) facts.add(fact);
		}
	}
}

function killer(byId: Map<string, TestFacts>, testId: string, mutant: string, file: string) {
	const test = byId.get(testId);
	if (test === undefined) {
		throw new Error(
			`The Stryker report names the test "${testId}" as the killer of mutant ${mutant} in ${file}, but its test files do not list this test.`
		);
	}
	return test;
}

function strykerFacts(tests: Tests, report: schema.MutationTestResult, moduleOf: ModuleOf) {
	const byId = new Map<string, TestFacts>();
	const testFiles = Object.entries(report.testFiles ?? {});
	for (const [file, { tests: fileTests }] of testFiles) {
		for (const { id, name } of fileTests) byId.set(id, testFacts(tests, file, name));
	}
	for (const [file, { mutants }] of Object.entries(report.files)) {
		for (const { id, killedBy = [] } of mutants) {
			for (const testId of killedBy) {
				const test = killer(byId, testId, id, file);
				if (moduleOf(file) === moduleOf(test.file)) test.facts.add(`kills mutant ${id} in ${file}`);
			}
		}
	}
}

// The report always keeps the tests whose checks no fact shows: agent tests check the agent labels, and
// server-render tests check the server build of a Svelte file, which coverage does not measure (tooling/svelte-coverage.ts).
const isExempt = (test: TestName) => test.file.endsWith('.agent.svelte.test.ts') || test.file.endsWith('.ssr.test.ts');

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

interface Analysis {
	tests: TestFacts[];
	keep: TestFacts[];
	redundant: TestFacts[];
	unmeasured: TestFacts[];
	coveredBy: (test: TestFacts) => TestFacts[];
	moduleOf: ModuleOf;
}

function format({ tests, keep, redundant, unmeasured, coveredBy, moduleOf }: Analysis) {
	const noFact = redundant.filter((test) => test.facts.size === 0).length;
	const count = (items: unknown[]) => String(items.length);
	const reasons = redundant.flatMap((test) => {
		const module = moduleOf(test.file);
		const reason =
			test.facts.size === 0
				? `  It kills no mutant and covers no measured code in its module ${module}. Check what it tests before you delete it.`
				: `  Kept tests of its module ${module} have all its facts (${countByKind(test.facts)}): ${coveredBy(test)
						.map((other) => label(other))
						.join('; ')}`;
		return [label(test), reason];
	});
	const unchecked = unmeasured.flatMap((test) => {
		return [
			label(test),
			`  Its module ${moduleOf(test.file)} has no measured code (no mutant and no covered code), so no report can check it. Keep it.`
		];
	});
	return [
		`Redundancy report: ${count(tests)} tests, ${count(keep)} to keep, ${count(redundant)} redundant, ${count(unmeasured)} with no measured code in its module. Redundant tests with no fact: ${String(noFact)}.`,
		...(reasons.length + unchecked.length > 0 ? [''] : []),
		...reasons,
		...unchecked,
		''
	].join('\n');
}

// Every source file that a report names: a file with a mutant or with code that a test covers.
function sourcesOf({ stryker, coverage }: ReportSources) {
	return [...Object.keys(stryker?.files ?? {}), ...(coverage?.tests ?? []).flatMap(({ covered }) => Object.keys(covered))];
}

// Every source and test file that a report names.
function filesOf({ stryker, coverage }: ReportSources) {
	return [
		...Object.keys(stryker?.files ?? {}),
		...Object.keys(stryker?.testFiles ?? {}),
		...(coverage?.tests ?? []).flatMap(({ file, covered }) => [file, ...Object.keys(covered)])
	];
}

export function analyse(sources: ReportSources): RedundancyReport {
	const byKey: Tests = new Map();
	const moduleOf = modules(filesOf(sources));
	if (sources.stryker !== undefined) strykerFacts(byKey, sources.stryker, moduleOf);
	if (sources.coverage !== undefined) coverageFacts(byKey, sources.coverage, moduleOf);
	const all = byKey.values().toArray();
	const measured = new Set(sourcesOf(sources).map((file) => moduleOf(file)));
	const tests = all.filter((test) => measured.has(moduleOf(test.file)));
	const unmeasured = all.filter((test) => !measured.has(moduleOf(test.file))).toSorted(byFileAndName);
	const kept = cover(tests, new Set(tests.filter((test) => isExempt(test))));
	const keep = tests.filter((test) => kept.has(test)).toSorted(byFileAndName);
	const redundant = tests.filter((test) => !kept.has(test)).toSorted(byFileAndName);
	const coveredByKept = (test: TestFacts) => coveredBy(test, keep);
	return {
		keep: keep.map((test) => name(test)),
		redundant: redundant.map((test) => ({ ...name(test), coveredBy: coveredByKept(test).map((other) => name(other)) })),
		unmeasured: unmeasured.map((test) => name(test)),
		text: format({ tests: all, keep, redundant, unmeasured, coveredBy: coveredByKept, moduleOf })
	};
}

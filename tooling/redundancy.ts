import type { schema } from '@stryker-mutator/api/core';

interface TestName {
	file: string;
	name: string;
}

interface RedundantTest extends TestName {
	// The kept tests that share a fact with the redundant test.
	coveredBy: TestName[];
}

export interface RedundancyReport {
	keep: TestName[];
	redundant: RedundantTest[];
	text: string;
}

// One raw report per source. Each source becomes facts on the same tests.
export interface ReportSources {
	stryker: schema.MutationTestResult;
}

interface TestFacts extends TestName {
	facts: Set<string>;
}

function strykerTests(report: schema.MutationTestResult): TestFacts[] {
	const byId = new Map<string, TestFacts>();
	const testFiles = Object.entries(report.testFiles ?? {});
	for (const [file, { tests }] of testFiles) {
		for (const { id, name } of tests) byId.set(id, { file, name, facts: new Set() });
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
	return byId.values().toArray();
}

// Agent tests check agent labels that no fact shows, so the report always keeps them.
const isAgentTest = (test: TestName) => test.file.endsWith('.agent.svelte.test.ts');

// Greedy set cover: keep the test that adds the most new facts until no test adds a fact.
function cover(tests: TestFacts[]): Set<TestFacts> {
	const keep = new Set(tests.filter((test) => isAgentTest(test)));
	const covered = new Set(keep.values().flatMap((test) => test.facts));
	const gain = (test: TestFacts) => test.facts.difference(covered).size;
	for (;;) {
		let best: TestFacts | undefined;
		for (const test of tests) if (gain(test) > (best === undefined ? 0 : gain(best))) best = test;
		if (best === undefined) return keep;
		keep.add(best);
		for (const fact of best.facts) covered.add(fact);
	}
}

const name = (test: TestName): TestName => ({ file: test.file, name: test.name });
const label = (test: TestName) => `${test.file} > ${test.name}`;
const byFileAndName = (a: TestName, b: TestName) => a.file.localeCompare(b.file) || a.name.localeCompare(b.name);

function format(tests: TestFacts[], keep: TestFacts[], redundant: TestFacts[], coveredBy: (test: TestFacts) => TestFacts[]) {
	const killsNone = redundant.filter((test) => test.facts.size === 0).length;
	const count = (items: unknown[]) => String(items.length);
	const reasons = redundant.flatMap((test) => {
		const reason =
			test.facts.size === 0
				? '  It kills no mutant. It can test code that Stryker does not mutate.'
				: `  Other tests kill its mutants (${String(test.facts.size)}): ${coveredBy(test)
						.map((other) => label(other))
						.join('; ')}`;
		return [label(test), reason];
	});
	return [
		`Redundancy report: ${count(tests)} tests, ${count(keep)} to keep, ${count(redundant)} redundant. Redundant tests that kill no mutant: ${String(killsNone)}.`,
		...(redundant.length > 0 ? [''] : []),
		...reasons,
		''
	].join('\n');
}

export function analyse(sources: ReportSources): RedundancyReport {
	const tests = strykerTests(sources.stryker);
	const kept = cover(tests);
	const keep = tests.filter((test) => kept.has(test)).toSorted(byFileAndName);
	const redundant = tests.filter((test) => !kept.has(test)).toSorted(byFileAndName);
	const coveredBy = (test: TestFacts) => keep.filter((other) => test.facts.values().some((fact) => other.facts.has(fact)));
	return {
		keep: keep.map((test) => name(test)),
		redundant: redundant.map((test) => ({ ...name(test), coveredBy: coveredBy(test).map((other) => name(other)) })),
		text: format(tests, keep, redundant, coveredBy)
	};
}

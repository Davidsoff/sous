import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, test } from 'vitest';

// This test proves which ignore hints the coverage provider reads when the hint ends with " -- reason".
// It runs Vitest with the v8 provider on generated files: each hinted file next to the same file with no hint.

interface Case {
	form: string;
	lines: string[];
	argument: boolean;
	withHint: string;
	withoutHint: string;
}

const HINT = '<hint>';
const PREFIXES = ['v8', 'c8', 'istanbul', 'node:coverage'];

const CASES: Case[] = [
	{
		form: 'next',
		lines: [
			'export function run(flag: boolean): string {',
			`\t/* ${HINT} next -- reason */`,
			"\tif (flag) return 'a';",
			"\treturn 'b';",
			'}'
		],
		argument: false,
		withHint: 'all covered',
		withoutHint: 'uncovered lines 3'
	},
	{
		form: 'if',
		lines: [
			'export function run(flag: boolean): string {',
			`\t/* ${HINT} if -- reason */`,
			'\tif (flag) {',
			"\t\treturn 'a';",
			'\t}',
			"\treturn 'b';",
			'}'
		],
		argument: false,
		withHint: 'all covered',
		withoutHint: 'uncovered lines 3, 4'
	},
	{
		form: 'else',
		lines: [
			'export function run(flag: boolean): string {',
			`\t/* ${HINT} else -- reason */`,
			'\tif (flag) {',
			"\t\treturn 'a';",
			'\t} else {',
			"\t\treturn 'b';",
			'\t}',
			'}'
		],
		argument: true,
		withHint: 'all covered',
		withoutHint: 'uncovered lines 5, 6'
	},
	{
		form: 'start and stop',
		lines: [
			'export function run(flag: boolean): string {',
			`\t/* ${HINT} start -- reason */`,
			"\tif (flag) return 'a';",
			`\t/* ${HINT} stop -- reason */`,
			"\tif (flag) return 'b';",
			"\treturn 'c';",
			'}'
		],
		argument: false,
		withHint: 'uncovered lines 5',
		withoutHint: 'uncovered lines 3, 5'
	},
	{
		form: 'file',
		lines: [
			`/* ${HINT} file -- reason */`,
			'export function run(flag: boolean): string {',
			"\tif (flag) return 'a';",
			"\treturn 'b';",
			'}'
		],
		argument: false,
		withHint: 'not in the report',
		withoutHint: 'uncovered lines 3'
	}
];

interface FileCoverage {
	statementMap: Partial<Record<string, { start: { line: number } }>>;
	s: Record<string, number>;
	branchMap: Partial<Record<string, { locations: { start: { line?: number } }[] }>>;
	b: Record<string, number[]>;
}

const VITEST = path.resolve('node_modules/vitest/vitest.mjs');
let root = '';
let coverage = new Map<string, FileCoverage>();

const slug = (text: string) => text.replaceAll(/[^0-9a-z]+/gv, '-');

function fileName(form: string, prefix: string | undefined): string {
	return prefix === undefined ? `${slug(form)}-without-hint.ts` : `${slug(form)}-${slug(prefix)}.ts`;
}

function source(lines: string[], prefix: string | undefined): string {
	// Without a prefix, the hint comment becomes a plain comment, so that the line numbers stay the same.
	const hint = prefix === undefined ? 'no hint: ' : `${prefix} ignore `;
	return lines.map((line) => line.replace(`${HINT} `, () => hint)).join('\n') + '\n';
}

function describeCoverage(name: string): string {
	const file = coverage.get(path.join(root, 'cases', name));
	if (file === undefined) return 'not in the report';
	const statements = Object.entries(file.s)
		.filter(([, count]) => count === 0)
		// eslint-disable-next-line sous/no-plain-object-lookup -- each id is a key of the same coverage report, not a name of Object.prototype.
		.map(([id]) => file.statementMap[id]?.start.line);
	const branches = Object.entries(file.b).flatMap(([id, counts]) =>
		// eslint-disable-next-line sous/no-plain-object-lookup -- each id is a key of the same coverage report, not a name of Object.prototype.
		counts.map((count, index) => (count === 0 ? file.branchMap[id]?.locations[index]?.start.line : undefined))
	);
	const lines = [...new Set([...statements, ...branches])].filter((line) => line !== undefined).toSorted((a, b) => a - b);
	return lines.length === 0 ? 'all covered' : `uncovered lines ${lines.join(', ')}`;
}

beforeAll(async () => {
	root = await mkdtemp(path.join(tmpdir(), 'sous-coverage-hints-'));
	await mkdir(path.join(root, 'cases'));
	const imports: string[] = [];
	const calls: string[] = [];
	for (const { form, lines, argument } of CASES) {
		for (const prefix of [undefined, ...PREFIXES]) {
			const name = fileName(form, prefix);
			const run = `run${String(calls.length)}`;
			await writeFile(path.join(root, 'cases', name), source(lines, prefix));
			imports.push(`import { run as ${run} } from './cases/${name}';`);
			calls.push(`\t${run}(${String(argument)});`);
		}
	}
	await writeFile(path.join(root, 'run.test.ts'), `${imports.join('\n')}\ntest('runs every case', () => {\n${calls.join('\n')}\n});\n`);
	const reports = path.join(root, 'coverage');
	await promisify(execFile)(
		process.execPath,
		[
			VITEST,
			'run',
			'--root',
			root,
			'--globals',
			'--coverage.enabled',
			'--coverage.provider=v8',
			'--coverage.reporter=json',
			'--coverage.include=cases/**',
			`--coverage.reportsDirectory=${reports}`
		],
		{ cwd: root }
	);
	const report = JSON.parse(await readFile(path.join(reports, 'coverage-final.json'), 'utf8')) as Record<string, FileCoverage>;
	coverage = new Map(Object.entries(report));
}, 60_000);

afterAll(async () => {
	await rm(root, { recursive: true, force: true });
});

test('the code that each hint would ignore is uncovered without the hint', () => {
	expect(CASES.map(({ form }) => describeCoverage(fileName(form, undefined)))).toEqual(CASES.map(({ withoutHint }) => withoutHint));
});

test('the provider reads each hint form with a trailing " -- reason" for each prefix', () => {
	const files = CASES.flatMap(({ form }) => PREFIXES.map((prefix) => fileName(form, prefix)));
	expect(Object.fromEntries(files.map((name) => [name, describeCoverage(name)]))).toEqual(
		Object.fromEntries(CASES.flatMap(({ form, withHint }) => PREFIXES.map((prefix) => [fileName(form, prefix), withHint])))
	);
});

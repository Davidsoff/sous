// Usage: npm run report:redundancy [-- <path>...]. With no path, it makes the full report (about 2 hours).
// With paths, it makes the report for the modules of the named files and folders only, in minutes.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Stryker } from '@stryker-mutator/core';
import config from '../stryker.config.mjs';
import { combineReports, scopedRuns } from '../tooling/scoped-redundancy.ts';

// Runs a command and stops this script with its exit code if it fails.
function run(/** @type {string} */ command, /** @type {string[]} */ commandArguments) {
	const { status } = spawnSync(command, commandArguments, { stdio: 'inherit' });
	if (status !== 0) process.exit(status ?? 1);
}

const paths = process.argv.slice(2);
if (paths.length === 0) {
	run('node_modules/.bin/stryker', ['run', 'stryker.redundancy.config.mjs']);
	run('npm', ['run', 'report:coverage-per-test']);
	run('node', ['scripts/redundancy-report.mjs']);
	process.exit(0);
}

// npm runs this script in the project folder. INIT_CWD is the folder where the user started npm.
const named = paths.map((file) => path.relative(process.cwd(), path.resolve(process.env.INIT_CWD ?? '.', file)));
const listed = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', 'src', 'tooling'], {
	encoding: 'utf8'
});
if (listed.status !== 0) {
	console.error(`redundancy: git ls-files could not list the files in src and tooling: ${listed.error?.message ?? listed.stderr.trim()}`);
	process.exit(1);
}
const files = listed.stdout.split('\0').filter((file) => file !== '');
const { runs, untested } = scopedRuns(named, files, config.mutate);
for (const module of untested) console.error(`redundancy: the module ${module} has no test file, so the report leaves it out.`);
// With no test file, Vitest would run every test of the repository.
if (runs.length === 0) {
	console.error('redundancy: no named module has a test file, so there is no report to make.');
	process.exit(1);
}

// The full report stays in reports/redundancy. The scoped run writes its files to a folder of its own.
const folder = 'reports/redundancy/scoped';
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });

const coverageOnly = runs.filter(({ stryker }) => stryker === undefined).map(({ module }) => module);
if (coverageOnly.length > 0) {
	console.error(`redundancy: these modules have no mutated file or no server test, so Stryker does not run: ${coverageOnly.join(', ')}.`);
}
const reports = [];
for (const [index, { stryker }] of runs.entries()) {
	if (stryker === undefined) continue;
	const fileName = `${folder}/mutation-${String(index)}.json`;
	const mutation = new Stryker({ configFile: 'stryker.redundancy.config.mjs', ...stryker, jsonReporter: { fileName } });
	await mutation.runMutationTest();
	reports.push(JSON.parse(readFileSync(fileName, 'utf8')));
}
writeFileSync(`${folder}/mutation.json`, JSON.stringify(combineReports(reports)));

const tests = runs.flatMap((scoped) => scoped.tests);
run('node_modules/.bin/vitest', [
	'run',
	'--config',
	'vitest.per-test-coverage.config.ts',
	`--coverage.reportsDirectory=${folder}/coverage`,
	...tests
]);
run('node', ['scripts/redundancy-report.mjs', '--stryker', `${folder}/mutation.json`, '--coverage', `${folder}/coverage/per-test.json`]);

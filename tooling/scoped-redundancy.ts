import type { schema } from '@stryker-mutator/api/core';
import path from 'node:path';
import { modules } from './redundancy.ts';

// The files of one module for a scoped redundancy report (npm run report:redundancy -- <path>...).
export interface ScopedRun {
	module: string;
	tests: string[];
	// The Stryker options of the run, as globs. A module with no mutated file or no server test has no Stryker run.
	stryker?: { mutate: string[]; testFiles: string[] };
}

const isTest = (file: string) => file.endsWith('.test.ts');
// vitest.stryker.config.ts runs only the server project, which leaves out the component tests.
const isServerTest = (file: string) => isTest(file) && !file.endsWith('.svelte.test.ts');
// Stryker reads each file as a glob, so put each glob character in a class: [...path] -> [[]...path[]].
const asGlobs = (paths: string[]) => paths.map((file) => file.replaceAll(/[\(\)*?\[\]\{\}]/gv, '[$&]'));

// A path is a file, or a folder that names each file in it.
function filesAt(named: string, files: string[]) {
	const folder = `${named.replace(/\/$/v, '')}/`;
	const found = files.filter((file) => file === named || file.startsWith(folder));
	if (found.length === 0) throw new Error(`${named} is not a file or a folder of the repository.`);
	return found;
}

// A glob with "!" removes the files that an earlier glob added, so the last glob that matches a file decides.
function isMutated(file: string, mutate: string[]) {
	const last = mutate.findLast((glob) => path.matchesGlob(file, glob.replace(/^!/v, '')));
	return last !== undefined && !last.startsWith('!');
}

// One run for each module that has a file in `paths`, and the modules with no test file. `files` are the files of the repository.
export function scopedRuns(paths: string[], files: string[], mutate: string[]) {
	const moduleOf = modules(files);
	const names = new Set(paths.flatMap((named) => filesAt(named, files)).map((file) => moduleOf(file)));
	const all = names
		.values()
		.map((module): ScopedRun => {
			const own = files.filter((file) => moduleOf(file) === module);
			const mutated = own.filter((file) => !isTest(file) && isMutated(file, mutate));
			const serverTests = own.filter((file) => isServerTest(file));
			const hasStrykerRun = mutated.length > 0 && serverTests.length > 0;
			return {
				module,
				tests: own.filter((file) => isTest(file)),
				...(hasStrykerRun && { stryker: { mutate: asGlobs(mutated), testFiles: asGlobs(serverTests) } })
			};
		})
		.toArray();
	return {
		runs: all.filter((run) => run.tests.length > 0),
		untested: all.filter((run) => run.tests.length === 0).map((run) => run.module)
	};
}

// One Stryker report from the reports of the runs. The analyser reads only the files and the test files.
// Each run numbers its tests from 0, so each test ID gets the index of its run as a prefix.
export function combineReports(reports: schema.MutationTestResult[]): schema.MutationTestResult {
	const files: schema.FileResultDictionary = {};
	const testFiles: schema.TestFileDefinitionDictionary = {};
	for (const [index, report] of reports.entries()) {
		const prefixed = (ids: string[]) => ids.map((id) => `${String(index)}:${id}`);
		for (const [file, result] of Object.entries(report.files)) {
			const mutants = result.mutants.map((mutant) => {
				return {
					...mutant,
					...(mutant.killedBy && { killedBy: prefixed(mutant.killedBy) }),
					...(mutant.coveredBy && { coveredBy: prefixed(mutant.coveredBy) })
				};
			});
			files[file] = { ...result, mutants };
		}
		const tested = Object.entries(report.testFiles ?? {});
		for (const [file, result] of tested) {
			testFiles[file] = { ...result, tests: result.tests.map((test) => ({ ...test, id: `${String(index)}:${test.id}` })) };
		}
	}
	return { schemaVersion: '2', thresholds: { high: 80, low: 60 }, files, testFiles };
}

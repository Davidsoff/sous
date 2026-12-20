import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parse, type AST } from 'svelte/compiler';
import { expect, test } from 'vitest';
import { createVitest } from 'vitest/node';
import type { V8CoverageProvider } from '@vitest/coverage-v8/dist/provider.js';

function isNode(value: unknown): value is AST.SvelteNode {
	return typeof value === 'object' && value !== null;
}

function* walk(node: AST.SvelteNode): Generator<AST.SvelteNode> {
	yield node;
	for (const child of Object.values(node).flat()) if (isNode(child)) yield* walk(child);
}

function lineOf(source: string, offset: number) {
	return source.slice(0, offset).split('\n').length;
}

// The client compile gives each {#if} and {:else if} tag one `if` statement. Its second path is the next {:else if} or {:else}.
// {#each} with {:else} and {#await} compile to functions, not to branches.
async function markup(file: string) {
	const source = await readFile(file, 'utf8');
	const ast = parse(source, { modern: true });
	// The modern AST has no key for a missing <script> or <style>, so the types do not see undefined.
	const blocks = [ast.module, ast.instance, ast.css].flatMap((block) => (block ? [block] : []));
	const lines = blocks.map((block): [start: number, end: number] => [lineOf(source, block.start), lineOf(source, block.end)]);
	return {
		ifTags: walk(ast.fragment)
			.filter((node) => node.type === 'IfBlock')
			.toArray().length,
		isMarkup: (line: number) => lines.every(([start, end]) => line < start || line > end)
	};
}

// The coverage map of each Svelte file without a test, from the client project, as `npx vitest run --coverage` makes it.
// The provider deletes the files in its reports directory, so it gets a new directory, not coverage/ of the outer test run.
async function svelteCoverage() {
	const reportsDirectory = await mkdtemp(path.join(tmpdir(), 'sous-svelte-branches-'));
	const coverage = { enabled: true, reporter: [], reportsDirectory };
	const vitest = await createVitest({ config: path.resolve('vite.config.ts'), coverage, watch: false });
	try {
		const provider = (await vitest.createCoverageProvider()) as V8CoverageProvider;
		const untested = await provider.getUntestedFiles([]);
		const files = untested.filter((file) => file.endsWith('.svelte'));
		// A test run gives the provider one such file of V8 coverage for each test file. These files ran no function.
		const result = files.map((file) => ({ url: `file://${file}`, functions: [], startOffset: 0 }));
		const run = path.join(reportsDirectory, 'client.json');
		await writeFile(run, JSON.stringify({ result }));
		provider.onAfterSuiteRun({ coverage: run, environment: 'client', projectName: 'client', testFiles: [] });
		return { files, map: await provider.generateCoverage({ allTestsRun: false }) };
	} finally {
		await vitest.close();
		await rm(reportsDirectory, { recursive: true, force: true });
	}
}

// The test starts Vite and compiles the 45 Svelte files: 2.3 s alone, 8 s with four busy processes on each CPU.
const timeout = 30_000;

// tooling/svelte-coverage.ts and tooling/svelte-source-map.ts change the branches of the coverage map. A branch that
// they lose has no coverage gate (sous-r0u.14), so this test counts the branches against the tags of the source.
test('the coverage map of each Svelte file has an `if` branch for each {#if} and {:else if} tag', { timeout }, async () => {
	const { files, map } = await svelteCoverage();
	expect(files).toContain(path.resolve('src/lib/components/PageHeader.svelte'));
	const lost = [];
	for (const file of files) {
		const { ifTags, isMarkup } = await markup(file);
		const branches = map.files().includes(file) ? Object.values(map.fileCoverageFor(file).branchMap) : [];
		const ifBranches = branches.filter((branch) => branch.type === 'if' && isMarkup(branch.loc.start.line)).length;
		if (ifBranches < ifTags) lost.push(`${path.relative(process.cwd(), file)}: ${String(ifTags)} tags, ${String(ifBranches)} branches`);
	}
	expect(lost).toEqual([]);
});

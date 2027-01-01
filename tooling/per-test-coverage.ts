// A Vitest coverage provider that records the coverage of each test, for the redundancy report (tooling/redundancy.ts).
// vitest.per-test-coverage.config.ts loads it, with tooling/per-test-coverage.setup.ts in each test project.
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import inspector from 'node:inspector/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { V8CoverageProvider } from '@vitest/coverage-v8/dist/provider.js';
import type { Profiler } from 'node:inspector';
import type { CoverageProviderModule, TestProject } from 'vitest/node';
import type { PerTestCoverage } from './redundancy.ts';

interface Suite {
	name: string;
	suite?: Suite;
}

interface TestTask extends Suite {
	file: { filepath: string };
}

type Script = Profiler.ScriptCoverage & { startOffset?: number };

interface TestResult {
	file: string;
	name: string;
	result: Script[];
}

type CoverageMap = Awaited<ReturnType<V8CoverageProvider['generateCoverage']>>;
type Covered = PerTestCoverage['tests'][number]['covered'];

interface Recorder {
	session?: inspector.Session | undefined;
	tests: TestResult[];
	reset(): Promise<void>;
	record(task: TestTask): Promise<void>;
}

// The module runner can load this module again for each test file, so the recorder is a global.
const RECORDER = Symbol.for('sous.per-test-coverage');
const globals = globalThis as typeof globalThis & { [RECORDER]?: Recorder | undefined };
const state: Recorder = (globals[RECORDER] ??= {
	tests: [],
	async reset() {
		await take();
	},
	async record(task) {
		state.tests.push({ file: task.file.filepath, name: testName(task), result: await take() });
	}
});

type Hook = (run: (context: { task: TestTask }) => Promise<void>) => void;

// The setup file gives the beforeEach and the afterEach of Vitest.
// The code that ran before the test (imports, beforeAll) belongs to no test.
export function recordEachTest(before: Hook, after: Hook): void {
	before(async () => {
		await state.reset();
	});
	after(async ({ task }) => {
		await state.record(task);
	});
}

// The Stryker test name: the suite names and the test name, joined with " > ".
function testName(task: TestTask) {
	const parts = [];
	for (let suite: Suite | undefined = task; suite !== undefined; suite = suite.suite) parts.push(suite.name);
	return parts.toReversed().join(' > ').trim();
}

// A take also sets the counts to zero, so each take has only the code that ran after the last take.
async function take() {
	if (state.session === undefined) throw new Error('The per-test coverage provider did not start.');
	const { result } = await state.session.post('Profiler.takePreciseCoverage');
	// A script that ran no code adds no fact. The provider later removes the files that the coverage include does not match.
	return result.filter((script) => {
		return (
			script.url.startsWith('file://') &&
			!script.url.includes('/node_modules/') &&
			script.functions.some((block) => block.ranges.some((range) => range.count > 0))
		);
	});
}

const hits = (counts: Record<string, number>) => {
	return Object.entries(counts)
		.filter(([, count]) => count > 0)
		.map(([id]) => Number(id));
};

function coveredIds(map: CoverageMap, root: string): Covered {
	const covered: Covered = {};
	for (const file of map.files()) {
		const { s, f, b } = map.fileCoverageFor(file).data;
		const branches = Object.entries(b).map(([id, counts]) => [id, hits(Object.fromEntries(counts.entries()))] as const);
		covered[path.relative(root, file)] = {
			statements: hits(s),
			functions: hits(f),
			branches: Object.fromEntries(branches.filter(([, locations]) => locations.length > 0))
		};
	}
	return covered;
}

const coverageModule: CoverageProviderModule = {
	async startCoverage() {
		state.session = new inspector.Session();
		state.session.connect();
		await state.session.post('Profiler.enable');
		await state.session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
	},

	// Vitest calls this after each test file. The file holds the coverage of each test of the test file.
	async takeCoverage(options) {
		const { moduleExecutionInfo, coverageFilesDirectory } = options as {
			moduleExecutionInfo?: Map<string, { startOffset: number }>;
			coverageFilesDirectory: string;
		};
		// The module runner wraps each module in a function. The offset is the length of the wrapper.
		const startOffset = (script: Script) => moduleExecutionInfo?.get(path.normalize(fileURLToPath(script.url)))?.startOffset ?? 0;
		const withOffset = (script: Script) => ({ ...script, startOffset: startOffset(script) });
		const tests = state.tests.map((test) => ({ ...test, result: test.result.map((script) => withOffset(script)) }));
		state.tests = [];
		const filename = path.join(coverageFilesDirectory, `coverage-${randomUUID()}.json`);
		await writeFile(filename, JSON.stringify({ result: [], tests }));
		return filename;
	},

	async stopCoverage() {
		await state.session?.post('Profiler.stopPreciseCoverage');
		await state.session?.post('Profiler.disable');
		state.session?.disconnect();
		state.session = undefined;
	},

	async getProvider() {
		// Only the main process needs the provider class. The workers do not import it.
		const { V8CoverageProvider: Provider } = await import('@vitest/coverage-v8/dist/provider.js');

		class PerTestCoverageProvider extends Provider {
			// Vitest gives this name to the workers as the provider. "v8" would load the v8 module in place of this one.
			override name = 'custom' as 'v8';

			// Writes per-test.json to the reports directory and gives Vitest an empty coverage map.
			override async generateCoverage() {
				const root = this.ctx.config.root;
				// convertCoverage is private in the types of the v8 provider.
				type Convert = (coverage: { result: Script[] }, project: TestProject, environment: string) => Promise<CoverageMap>;
				const convert = (this as unknown as { convertCoverage: Convert }).convertCoverage.bind(this);
				const tests: PerTestCoverage['tests'] = [];
				let pending: TestResult[] = [];
				await this.readCoverageFiles<{ tests: TestResult[] }>({
					onFileRead: (coverage) => {
						pending.push(...coverage.tests);
					},
					onFinished: async (project, environment) => {
						for (const test of pending) {
							const map = await convert({ result: test.result }, project, environment);
							tests.push({ file: path.relative(root, test.file), name: test.name, covered: coveredIds(map, root) });
						}
						pending = [];
					},
					// eslint-disable-next-line @typescript-eslint/no-empty-function -- the debug log is off, so it prints nothing.
					onDebug: Object.assign(() => {}, { enabled: false })
				});
				tests.sort((a, b) => a.file.localeCompare(b.file));
				await mkdir(this.options.reportsDirectory, { recursive: true });
				await writeFile(path.join(this.options.reportsDirectory, 'per-test.json'), JSON.stringify({ tests } satisfies PerTestCoverage));
				return this.createCoverageMap();
			}
		}
		return new PerTestCoverageProvider();
	}
};

export default coverageModule;

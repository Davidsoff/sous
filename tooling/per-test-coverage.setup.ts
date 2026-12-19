/* v8 ignore file -- Vitest loads this setup file in the child run of tooling/per-test-coverage.test.ts, which tests it there. */
// vitest.per-test-coverage.config.ts puts this file first in each test project. Its afterEach then runs last,
// after the cleanup of the test, so the coverage of the test includes its cleanup.
import { afterEach, beforeEach } from 'vitest';

interface Recorder {
	reset(): Promise<void>;
	record(task: unknown): Promise<void>;
}

const recorder = (globalThis as Record<symbol, Recorder | undefined>)[Symbol.for('sous.per-test-coverage')];
if (recorder === undefined) throw new Error('Run this setup file with the coverage provider of tooling/per-test-coverage.ts.');

// The code that ran before the test (imports, beforeAll) belongs to no test.
beforeEach(async () => {
	await recorder.reset();
});
afterEach(async ({ task }) => {
	await recorder.record(task);
});

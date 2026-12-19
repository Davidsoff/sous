import { afterEach, beforeEach, expect, test, vi } from 'vitest';
// Stryker runs this test for the setup file through this import. The per-test coverage run has loaded the file already.
import './per-test-coverage.setup';

const given = vi.hoisted(() => [] as unknown[][]);
// The per-test coverage run uses the other exports of the module, so the mock keeps them.
vi.mock('./per-test-coverage', async (original) => {
	return {
		...(await original<typeof import('./per-test-coverage')>()),
		recordEachTest(...hooks: unknown[]) {
			given.push(hooks);
		}
	};
});

test('records the coverage of each test through the hooks of Vitest', async () => {
	given.length = 0;
	const copy = './per-test-coverage.setup.ts?copy';
	await import(/* @vite-ignore */ copy);
	expect(given).toEqual([[beforeEach, afterEach]]);
});

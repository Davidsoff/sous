import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import './per-test-coverage.setup';

// The setup file runs when the test file loads, before Vitest clears the mocks, so the mock keeps its own list.
const given = vi.hoisted(() => [] as unknown[][]);
vi.mock('./per-test-coverage', () => {
	return {
		recordEachTest(...hooks: unknown[]) {
			given.push(hooks);
		}
	};
});

test('records the coverage of each test through the hooks of Vitest', () => {
	expect(given).toEqual([[beforeEach, afterEach]]);
});

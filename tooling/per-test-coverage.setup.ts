// vitest.per-test-coverage.config.ts puts this file first in each test project. Its afterEach then runs last,
// after the cleanup of the test, so the coverage of the test includes its cleanup.
import { afterEach, beforeEach } from 'vitest';
import { recordEachTest } from './per-test-coverage';

recordEachTest(beforeEach, afterEach);

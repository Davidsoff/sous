// @ts-check
import config from './stryker.config.mjs';

// The redundancy report (npm run report:redundancy) needs every test that kills each mutant.
// Without disableBail, Stryker stops at the first killer. The incremental file would skip tests, so it is off.
/**
@type {import('@stryker-mutator/api/core').PartialStrykerOptions}
*/
export default {
	...config,
	disableBail: true,
	incremental: false,
	reporters: ['progress', 'json'],
	jsonReporter: { fileName: 'reports/redundancy/mutation.json' },
	// The report shows redundant tests. It is not a gate, so a low score does not stop it.
	thresholds: { ...config.thresholds, break: null }
};

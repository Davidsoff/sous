import type { TestProjectInlineConfiguration } from 'vitest/config';
import config from './vite.config';

// The redundancy report (npm run report:redundancy) reads the coverage of each test from this run.
// Only this config loads the provider and the setup file, so the normal test run and the coverage run stay the same.
const projects = (config.test?.projects ?? []) as TestProjectInlineConfiguration[];
const setupFile = './tooling/per-test-coverage.setup.ts';

export default {
	...config,
	test: {
		...config.test,
		coverage: {
			...config.test?.coverage,
			enabled: true,
			provider: 'custom',
			customProviderModule: './tooling/per-test-coverage.ts',
			reporter: [],
			thresholds: undefined,
			reportsDirectory: 'reports/redundancy/coverage'
		},
		projects: projects.map((project) => {
			return {
				...project,
				test: { ...project.test, setupFiles: [setupFile, ...[project.test?.setupFiles ?? []].flat()] }
			};
		})
	}
};

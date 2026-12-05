import type { TestProjectInlineConfiguration } from 'vitest/config';
import config from './vite.config';

// Stryker runs only the node project: src/lib/**/*.ts is covered by node tests,
// and the jsdom component tests would slow every mutant down without adding kills.
const projects = (config.test?.projects ?? []) as TestProjectInlineConfiguration[];

export default {
	...config,
	test: {
		...config.test,
		// An explicit list keeps Vitest's GitHub reporter off: in CI it appended a summary per mutant run.
		reporters: ['default'],
		projects: projects.filter((project) => project.test?.name === 'server')
	}
};

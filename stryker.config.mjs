// @ts-check
/**
@type {import('@stryker-mutator/api/core').PartialStrykerOptions}
*/
export default {
	testRunner: 'vitest',
	plugins: ['@stryker-mutator/vitest-runner'],
	vitest: { configFile: 'vitest.stryker.config.ts' },
	// The TypeScript of the app and of the tooling, without tests, test helpers, fixtures, type files, rune files and Svelte files.
	// The per-file coverage thresholds still apply to the rune files and the Svelte files.
	mutate: [
		'src/hooks.server.ts',
		'src/lib/**/*.ts',
		'tooling/**/*.ts',
		'!tooling/**/*.test.ts',
		'!src/lib/**/*.test.ts',
		'!src/lib/**/*.d.ts',
		'!src/lib/**/types.ts',
		// Rune files need the Svelte compiler, which rejects instrumented $state/$derived calls.
		'!src/lib/**/*.svelte.ts',
		// kit.ts only passes the SvelteKit navigation through. The tests mock it.
		'!src/lib/ui/kit.ts',
		'!src/lib/server/test-helpers.ts',
		'!src/lib/server/import/test-model.ts',
		'!src/lib/server/services/test-store.ts',
		'!src/lib/server/supermarket/test-picnic.ts',
		// The route handlers and the page loads.
		'src/routes/**/*.ts',
		'!src/routes/**/*.test.ts',
		'!src/routes/**/*.svelte.ts',
		'!src/routes/**/test-*.ts',
		'!src/routes/**/fixtures.ts'
	],
	// The Python venv in .tools has links that the sandbox copy cannot follow.
	ignorePatterns: ['/.tools', '/.beads', '/.agents', '/.claude'],
	coverageAnalysis: 'perTest',
	ignoreStatic: true,
	incremental: true,
	incrementalFile: 'reports/stryker-incremental.json',
	reporters: ['clear-text', 'progress', 'html', 'json'],
	htmlReporter: { fileName: 'reports/mutation/index.html' },
	jsonReporter: { fileName: 'reports/mutation/mutation.json' },
	thresholds: { high: 90, low: 80, break: 80 },
	timeoutMS: 20_000
};

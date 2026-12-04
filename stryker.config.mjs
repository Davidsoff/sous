// @ts-check
/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
	testRunner: 'vitest',
	plugins: ['@stryker-mutator/vitest-runner'],
	vitest: { configFile: 'vite.config.ts' },
	mutate: [
		'src/lib/**/*.ts',
		'!src/lib/**/*.test.ts',
		'!src/lib/**/*.d.ts',
		'!src/lib/**/types.ts',
		'!src/lib/**/*.svelte.ts',
		'!src/lib/server/cooklang/wasm.ts',
		'!src/lib/server/env.ts',
		'!src/lib/server/context.ts'
	],
	coverageAnalysis: 'perTest',
	ignoreStatic: true,
	incremental: true,
	incrementalFile: 'reports/stryker-incremental.json',
	reporters: ['clear-text', 'progress', 'html', 'json'],
	htmlReporter: { fileName: 'reports/mutation/index.html' },
	jsonReporter: { fileName: 'reports/mutation/mutation.json' },
	thresholds: { high: 90, low: 80, break: 80 },
	timeoutMS: 20000
};

import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';
import { ignoreSvelteCompilerBranches } from './tooling/svelte-coverage.ts';
import { svelteIfBlockMappings } from './tooling/svelte-source-map.ts';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in Svelte 6.
				runes: ({ filename }) => (filename.split(/[\/\\]/v).includes('node_modules') ? undefined : true)
			},
			adapter: adapter({ precompress: true })
		}),
		process.env['VITEST'] ? svelteIfBlockMappings() : undefined
	],
	ssr: {
		external: ['@cooklang/cooklang']
	},
	test: {
		env: { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
		coverage: {
			provider: 'v8',
			ignoreNode: ignoreSvelteCompilerBranches,
			include: ['src/hooks.server.ts', 'src/lib/**/*.{ts,svelte}', 'src/routes/**/*.{ts,svelte}', 'tooling/**/*.ts'],
			thresholds: {
				// The total of all files.
				100: true,
				// Each TypeScript file needs full coverage. The glob also matches the rune files (.svelte.ts).
				'**/*.ts': { 100: true, perFile: true },
				// Each Svelte file needs full coverage, branches included. tooling/svelte-coverage.ts removes the branches that the Svelte compiler adds.
				// tooling/svelte-source-map.ts maps each {#if} block whose test is a prop or a call, which the Svelte compiler does not map.
				'**/*.svelte': { 100: true, perFile: true }
			},
			exclude: [
				'**/*.test.ts',
				'src/**/test-*.ts',
				'**/fixtures/**',
				'src/routes/**/fixtures.ts',
				'src/lib/**/types.ts',
				'src/routes/**/$types.d.ts'
			]
		},
		projects: [
			{
				extends: true,
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.test.ts', 'tooling/**/*.test.ts'],
					exclude: ['src/**/*.svelte.test.ts']
				}
			},
			{
				extends: true,
				plugins: [svelteTesting()],
				test: {
					name: 'client',
					environment: 'jsdom',
					include: ['src/**/*.svelte.test.ts'],
					setupFiles: ['./src/test/setup.ts'],
					// An agent test takes 1 to 3 seconds, but more than the default of 5 seconds when other commands use the CPUs (sous-0qj).
					testTimeout: 20_000,
					css: false
				}
			}
		]
	}
});

import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';
import { ignoreSvelteCompilerBranches } from './tooling/svelte-coverage.ts';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in Svelte 6.
				runes: ({ filename }) => (filename.split(/[\/\\]/v).includes('node_modules') ? undefined : true)
			},
			adapter: adapter({ precompress: true })
		})
	],
	ssr: {
		external: ['@cooklang/cooklang']
	},
	test: {
		env: { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
		coverage: {
			provider: 'v8',
			ignoreNode: ignoreSvelteCompilerBranches,
			include: ['src/lib/**/*.{ts,svelte}', 'src/routes/**/*.{ts,svelte}', 'tooling/**/*.ts'],
			thresholds: {
				statements: 97,
				branches: 94,
				functions: 97,
				lines: 97,
				// The domain code: each file needs full coverage.
				'src/lib/cooklang/**/*.ts': { 100: true, perFile: true },
				// Browser helpers, rune files included.
				'src/lib/ui/**/*.ts': { perFile: true, statements: 100, branches: 100, functions: 100, lines: 100 },
				// The server library: each file needs full coverage.
				'src/lib/server/**/*.ts': { 100: true, perFile: true },
				// The shared components and their rune files. The Svelte compiler branches are filtered out.
				'src/lib/components/**/*.{ts,svelte}': { 100: true, perFile: true },
				// The route handlers: each file needs full coverage.
				'src/routes/**/*.ts': { 100: true, perFile: true },
				// The route pages and the root layout. The Svelte compiler branches are filtered out, so the branch floor is 100%.
				'src/routes/**/*.svelte': { 100: true, perFile: true }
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
					css: false
				}
			}
		]
	}
});

// @ts-check
// Layer rules for Sous. Run with `depcruise src`. Every rule is an error.

// Tests and their helpers: they may import devDependencies and src/lib/server.
const TEST = [String.raw`\.test\.ts$`, '^src/test/', String.raw`/test-[a-z-]+\.ts$`, String.raw`/fixtures\.ts$`];
const ENTRY_POINTS = [
	String.raw`^src/routes/.*\+[a-z.]+\.(ts|svelte)$`,
	String.raw`^src/hooks\.server\.ts$`,
	String.raw`^src/service-worker/index\.ts$`,
	String.raw`^src/app\.d\.ts$`,
	String.raw`^src/lib/index\.ts$`,
	...TEST
];
// SvelteKit provides these modules at build time. They have no file to resolve.
const VIRTUAL_MODULES = String.raw`^(\$app/|\$env/|\$service-worker$|\./\$types$|\$types$)`;
// Vite bundles Svelte and @sveltejs/kit into the app, so production code can import them.
const BUNDLED_DEV_PACKAGES = '(^|/)node_modules/(svelte|@sveltejs/kit|esm-env|clsx)/';

/**
@type {import('dependency-cruiser').IConfiguration}
*/
module.exports = {
	forbidden: [
		{
			name: 'cooklang-is-pure',
			comment: 'src/lib/cooklang is isomorphic domain code. It must not import app layers or Svelte.',
			severity: 'error',
			from: { path: '^src/lib/cooklang/' },
			to: {
				path: ['^src/lib/(server|ui|components)/', '(^|/)node_modules/(svelte|@sveltejs/[^/]+)/', '^(svelte|@sveltejs/)']
			}
		},
		{
			name: 'client-not-to-server',
			comment: 'src/lib/ui and src/lib/components run in the browser. They must not import src/lib/server.',
			severity: 'error',
			from: { path: '^src/lib/(ui|components)/', pathNot: TEST },
			to: { path: '^src/lib/server/' }
		},
		{
			name: 'server-only-from-server',
			comment:
				'Only *.server.ts, +server.ts, hooks.server.ts, src/lib/server and tests import src/lib/server. ' +
				'The SvelteKit $lib/server guard does not apply to #lib imports.',
			severity: 'error',
			from: {
				pathNot: [
					'^src/lib/server/',
					String.raw`\.server\.ts$`,
					String.raw`(^|/)\+server\.ts$`,
					String.raw`^src/hooks\.server\.ts$`,
					// App.Locals in app.d.ts names the server context types.
					String.raw`^src/app\.d\.ts$`,
					...TEST
				]
			},
			to: { path: '^src/lib/server/' }
		},
		{
			name: 'shopping-view-types-only',
			comment:
				'src/lib/cooklang/shopping-view.ts holds only the shopping view types. Outside src/lib/server, import it with `import type`.',
			severity: 'error',
			from: { pathNot: '^src/lib/server/' },
			to: { path: String.raw`^src/lib/cooklang/shopping-view\.ts$`, dependencyTypesNot: ['type-only'] }
		},
		{
			name: 'picnic-api-only-in-its-client',
			comment: 'picnic-api is unofficial and can change. Only src/lib/server/supermarket/picnic-client.ts imports it.',
			severity: 'error',
			from: { pathNot: String.raw`^src/lib/server/supermarket/picnic-client\.ts$` },
			to: { path: '(^|/)node_modules/picnic-api/' }
		},
		{
			name: 'no-circular',
			comment: 'This dependency is part of a cycle. Break the cycle.',
			severity: 'error',
			from: {},
			to: { circular: true }
		},
		{
			name: 'no-orphans',
			comment: 'Nothing imports this module and it is not an entry point. Use it or remove it.',
			severity: 'error',
			from: {
				orphan: true,
				pathNot: [String.raw`\.d\.ts$`, ...ENTRY_POINTS]
			},
			to: {}
		},
		{
			name: 'not-to-dev-dep',
			comment: 'Production code imports a devDependency. Move the package to dependencies or remove the import.',
			severity: 'error',
			from: { path: '^src/', pathNot: TEST },
			to: {
				dependencyTypes: ['npm-dev'],
				dependencyTypesNot: ['type-only'],
				pathNot: BUNDLED_DEV_PACKAGES
			}
		},
		{
			name: 'no-non-package-json',
			comment: 'This module imports a package that is not in package.json. Add it to package.json.',
			severity: 'error',
			from: {},
			to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'], pathNot: VIRTUAL_MODULES }
		},
		{
			name: 'not-to-unresolvable',
			comment: 'This import does not resolve to a file. Fix the path or install the package.',
			severity: 'error',
			from: {},
			to: { couldNotResolve: true, pathNot: VIRTUAL_MODULES }
		},
		{
			name: 'no-deprecated-core',
			comment: 'This module imports a deprecated Node.js core module.',
			severity: 'error',
			from: {},
			to: { dependencyTypes: ['core'], path: '^(punycode|domain|constants|sys|_linklist|_stream_wrap)$' }
		},
		{
			name: 'not-to-deprecated',
			comment: 'This module imports a deprecated npm package.',
			severity: 'error',
			from: {},
			to: { dependencyTypes: ['deprecated'] }
		},
		{
			name: 'no-duplicate-dependency-types',
			comment: 'This package is in more than one dependencies section of package.json.',
			severity: 'error',
			from: {},
			to: { moreThanOneDependencyType: true, dependencyTypesNot: ['type-only'] }
		}
	],
	options: {
		doNotFollow: { path: 'node_modules' },
		// Count type-only imports, so that a module used only for its types is not an orphan.
		tsPreCompilationDeps: true,
		tsConfig: { fileName: 'tsconfig.json' },
		enhancedResolveOptions: {
			exportsFields: ['exports'],
			conditionNames: ['import', 'svelte', 'browser', 'node', 'default', 'types'],
			mainFields: ['svelte', 'module', 'main', 'types'],
			extensions: ['.ts', '.js', '.svelte', '.d.ts', '.json']
		}
	}
};

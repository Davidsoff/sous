import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import regexp from 'eslint-plugin-regexp';
import sonarjs from 'eslint-plugin-sonarjs';
import svelte from 'eslint-plugin-svelte';
import unicorn from 'eslint-plugin-unicorn';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { plugin as sous } from './tooling/eslint-plugin.ts';

const sourceFiles = ['**/*.{js,mjs,cjs,ts,mts,cts,svelte}'];
const testFiles = ['**/*.test.ts', 'src/test/**'];
const nodeFiles = ['*.{js,mjs,cjs,ts}', 'scripts/**'];

export default defineConfig(
	globalIgnores([
		'build/',
		'.svelte-kit/',
		'reports/',
		'coverage/',
		'.stryker-tmp*',
		'.tools/',
		'static/',
		'.agents/skills/',
		'.beads/',
		'node_modules/'
	]),
	{
		// This replaces eslint-comments/no-unused-disable, which reports nothing with flat config.
		linterOptions: {
			reportUnusedDisableDirectives: 'error',
			reportUnusedInlineConfigs: 'error'
		}
	},
	{ files: sourceFiles, extends: [js.configs.recommended] },
	{ files: sourceFiles, extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked] },
	{ files: sourceFiles, extends: [svelte.configs.recommended] },
	{ files: sourceFiles, extends: [regexp.configs['flat/all']] },
	{ files: sourceFiles, extends: [sonarjs.configs.recommended] },
	{ files: sourceFiles, extends: [unicorn.configs.all] },
	{ files: sourceFiles, extends: [comments.recommended] },
	{
		files: sourceFiles,
		languageOptions: {
			globals: { ...globals.browser, ...globals.node },
			parserOptions: {
				projectService: {
					allowDefaultProject: ['*.js', '*.mjs', '*.cjs', '.*.cjs', '.*.mjs', 'scripts/*.mjs', 'scripts/browser/*.mjs'],
					// The default of 8 is too low for the root configs and the scripts together.
					maximumDefaultProjectFileMatchCount_THIS_WILL_SLOW_DOWN_LINTING: 32
				},
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.svelte']
			}
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts'],
		languageOptions: {
			parserOptions: { parser: tseslint.parser }
		}
	},
	{
		files: ['src/service-worker/**'],
		languageOptions: { globals: { ...globals.serviceworker } }
	},
	{
		files: sourceFiles,
		plugins: { sous },
		rules: {
			// AGENTS.md conventions.
			'svelte/require-each-key': 'error',
			'svelte/no-at-html-tags': 'error',
			// reportUnusedDisableDirectives covers only the script of a Svelte file, not a comment in the markup.
			'svelte/comment-directive': ['error', { reportUnusedDisableDirectives: true }],
			'svelte/block-lang': ['error', { enforceScriptPresent: false, script: ['ts'], style: [null] }],
			'svelte/no-restricted-html-elements': [
				'error',
				{ elements: ['button'], message: 'Use Button from @ui-sdk/svelte/button.' },
				{ elements: ['input'], message: 'Use Input from @ui-sdk/svelte/input (in a Field with a FieldLabel).' },
				{ elements: ['select'], message: 'Use Select from @ui-sdk/svelte/select.' },
				{ elements: ['textarea'], message: 'Use Textarea from @ui-sdk/svelte/textarea.' }
			],
			'no-restricted-imports': [
				'error',
				{
					paths: [
						{ name: '$lib', message: '$lib does not exist. Import with #lib/... and a .ts extension.' },
						{
							name: '@ui-sdk/svelte/alert-dialog',
							importNames: ['confirm'],
							message:
								'Use ConfirmDialog from #lib/components/ConfirmDialog.svelte and createConfirmDialog from #lib/components/confirm-dialog.svelte.ts.'
						}
					],
					patterns: [
						{ group: ['$lib/*'], message: '$lib does not exist. Import with #lib/... and a .ts extension.' },
						{ group: ['$env/*'], message: '$env does not exist. Server code reads process.env.' }
					]
				}
			],
			'@eslint-community/eslint-comments/require-description': 'error',
			// A coverage ignore hint needs a reason, as a disable comment does: "v8 ignore next -- reason".
			'sous/coverage-ignore-reason': 'error',
			// A string-key lookup on a plain object finds Object.prototype members ("toString"), a bug in the sous-r0u work.
			'sous/no-plain-object-lookup': 'error',

			// Framework and API contracts.
			// SvelteKit route files start with "+" (+page.svelte, +layout.server.ts).
			'unicorn/filename-case': ['error', { cases: { kebabCase: true, pascalCase: true }, ignore: [String.raw`^\+`] }],
			// The JSON bodies, the API types and the Cooklang types use null.
			'unicorn/no-null': 'off',
			// SvelteKit names (PageProps, params), the Svelte props rune and the ui-sdk agent refs.
			'unicorn/name-replacements': [
				'error',
				{
					allowList: {
						props: true,
						Props: true,
						PageProps: true,
						LayoutProps: true,
						pageProps: true,
						params: true,
						e: true,
						db: true,
						env: true,
						ref: true,
						refs: true
					}
				}
			],
			// These names mirror DOM and ui-sdk properties (input.checked, navigator.onLine, Dialog open).
			// ask, confirm* and mutate (documented in docs/ui-building-blocks.md) resolve to a boolean.
			'unicorn/consistent-boolean-name': [
				'error',
				{
					ignore: [
						'^open$',
						'^disabled$',
						'^checked$',
						'^required$',
						'^hidden$',
						'^loading$',
						'^busy$',
						'^online$',
						'^onLine$',
						'^ask$',
						'^confirm[A-Z]',
						'^mutate$'
					]
				}
			],
			// Svelte components receive the class prop as `class: className`, so only "new" is disallowed.
			'unicorn/no-keyword-prefix': ['error', { disallowedPrefixes: ['new'] }],
			// Node 22 and the supported browsers have no Temporal.
			'unicorn/prefer-temporal': 'off',
			// Node 22 (the runtime in the Dockerfile) has no Error.isError, RegExp.escape, Iterator.concat or Uint8Array#toBase64.
			'unicorn/prefer-error-is-error': 'off',
			'unicorn/prefer-regexp-escape': 'off',
			'unicorn/prefer-iterator-concat': 'off',
			'unicorn/prefer-uint8array-base64': 'off',
			// Sous runs the `git` command found on PATH by design; the container image fixes PATH.
			'sonarjs/no-os-command-from-path': 'off',
			// An empty string falls back on purpose (headers, form fields), so || stays correct for strings.
			'@typescript-eslint/prefer-nullish-coalescing': ['error', { ignorePrimitives: { string: true } }],
			// unicorn/prefer-unicode-code-point-escapes asks for \u{26}; this rule asked for \x26 in the same places.
			'regexp/hexadecimal-escape': 'off',
			// TypeScript noUnusedParameters also ignores names that start with "_".
			'@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'all' }],
			// regexp/require-unicode-sets-regexp asks for the stricter v flag, which replaces u.
			'regexp/require-unicode-regexp': 'off',
			// unicorn/escape-case wants upper case escapes; the regexp default (lower case) gives circular fixes.
			'regexp/letter-case': ['error', { unicodeEscape: 'uppercase', hexadecimalEscape: 'uppercase' }],
			// TypeScript 6 reports TS1508 for a lone & in a v-flag class, so \& must stay valid.
			'no-useless-escape': ['error', { allowRegexCharacters: ['&'] }],
			// @typescript-eslint/no-deprecated reports the same uses with the TypeScript message.
			'sonarjs/deprecation': 'off',
			// `void task` hid failures (AGENTS.md: never swallow errors silently). Handle the error or give a reason.
			'@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false }],
			// tsconfig.json sets noPropertyAccessFromIndexSignature, so an index signature needs brackets (dataset['tone']).
			'@typescript-eslint/dot-notation': ['error', { allowIndexSignaturePropertyAccess: true }],
			// tsconfig.json sets exactOptionalPropertyTypes, so `name?: T | undefined` also accepts an explicit undefined.
			'sonarjs/no-redundant-optional': 'off'
		}
	},
	{
		files: ['**/*.svelte'],
		rules: {
			// Top-level variables of a component script are per-instance state, not module state.
			'unicorn/no-top-level-assignment-in-function': 'off',
			// Sous has no paths.base, and most hrefs come from helpers (recipeUrl, NAV_ITEMS) that the rule cannot read.
			'svelte/no-navigation-without-resolve': ['error', { ignoreLinks: true }],
			// {@render snippet()} is how Svelte shows a snippet, and a snippet returns nothing.
			'sonarjs/no-use-of-empty-return-value': 'off'
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts'],
		ignores: testFiles,
		rules: {
			// The server shares the state of a module between all requests, a bug that only the review of PR #28 found.
			'sous/no-module-state': 'error'
		}
	},
	{
		files: ['src/lib/v-flag-regex.test.ts'],
		rules: {
			// This test proves that \& is valid in a v-flag class, which regexp/no-useless-escape cannot allow.
			'regexp/no-useless-escape': 'off'
		}
	},
	{
		files: ['src/lib/cooklang/shopping-view.ts'],
		rules: {
			// The browser imports this file for its types only (lint:deps rule shopping-view-types-only).
			'no-restricted-syntax': [
				'error',
				...[
					"ExportNamedDeclaration[exportKind='value']",
					"ExportAllDeclaration[exportKind='value']",
					'ExportDefaultDeclaration',
					'TSExportAssignment'
				].map((selector) => ({ selector, message: 'shopping-view.ts holds only the shopping view types. Export types only.' }))
			]
		}
	},
	{
		files: ['src/lib/server/import/safe-fetch.ts'],
		rules: {
			// The SSRF guard lists the private and reserved IP ranges that it blocks.
			'sonarjs/no-hardcoded-ip': 'off'
		}
	},
	{
		files: ['**/*.{js,mjs,cjs}'],
		rules: {
			// Plain JavaScript has no type annotations, so many values are `any`.
			'@typescript-eslint/no-unsafe-argument': 'off',
			'@typescript-eslint/no-unsafe-assignment': 'off',
			'@typescript-eslint/no-unsafe-call': 'off',
			'@typescript-eslint/no-unsafe-member-access': 'off',
			'@typescript-eslint/no-unsafe-return': 'off'
		}
	},
	{
		files: testFiles,
		rules: {
			'@typescript-eslint/no-non-null-assertion': 'off',
			'sonarjs/no-duplicate-string': 'off',
			'max-lines-per-function': 'off',
			// Mocks such as vi.fn(async () => {}) keep the signature of the API that they replace.
			'@typescript-eslint/no-empty-function': 'off',
			'@typescript-eslint/require-await': 'off',
			// beforeEach and afterEach assign the shared fixtures of a test file.
			'unicorn/no-top-level-assignment-in-function': 'off',
			// The SSRF and proxy tests use private IP addresses as input.
			'sonarjs/no-hardcoded-ip': 'off',
			// URL test data needs HTTP and FTP links.
			'sonarjs/no-clear-text-protocols': 'off'
		}
	},
	{
		files: nodeFiles,
		languageOptions: { globals: { ...globals.node } }
	},
	{
		files: ['src/test/setup.ts'],
		rules: {
			// The setup file installs the globals that jsdom lacks.
			'unicorn/no-global-object-property-assignment': 'off'
		}
	},
	{
		files: ['scripts/**'],
		rules: {
			// The scripts are command-line programs and set the exit code.
			'unicorn/no-process-exit': 'off'
		}
	},
	prettier
);

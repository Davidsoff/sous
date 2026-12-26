import { defineConfig } from 'cspell';
import lock from './skills-lock.json' with { type: 'json' };

// The skills CLI installs the skills in skills-lock.json. Sous owns and checks each other skill in .agents/skills.
const lockedSkills = Object.keys(lock.skills);

export default defineConfig({
	version: '0.2',
	language: 'en,en-GB',
	enableGlobDot: true,
	useGitignore: true,
	files: ['**/*.{ts,svelte,js,mjs,cjs,md,yml,yaml,json,jsonc}', '**/Dockerfile'],
	ignorePaths: [
		'.git/',
		'node_modules/',
		'build/',
		'reports/',
		'.svelte-kit/',
		'.stryker-tmp*',
		'.tools/',
		'.beads/!(PRIME.md)',
		...lockedSkills.map((skill) => `.agents/skills/${skill}/`),
		'package-lock.json',
		'skills-lock.json',
		'static/',
		'.claude/settings*.json',
		'tools/requirements.txt',
		'deploy/k8s/schemas/',
		'tools/schemas/',
		'cspell.config.mjs',
		'project-words.txt'
	],
	dictionaryDefinitions: [{ name: 'project-words', path: './project-words.txt', addWords: true }],
	dictionaries: [
		'project-words',
		'typescript',
		'node',
		'npm',
		'html',
		'css',
		'svelte',
		'bash',
		'docker',
		'k8s',
		'software-terms',
		'fullstack'
	],
	ignoreRegExpList: ['percent-encoding', 'base64-strings', 'hex-hashes'],
	patterns: [
		{ name: 'percent-encoding', pattern: '/%[0-9A-Fa-f]{2}/g' },
		{ name: 'base64-strings', pattern: '/[A-Za-z0-9+/_-]{40,}={0,2}/g' },
		{ name: 'hex-hashes', pattern: '/\\b[0-9a-f]{7,64}\\b/gi' }
	],
	overrides: [
		{
			filename: [
				'src/lib/cooklang/**',
				'src/lib/server/import/**',
				'src/lib/server/supermarket/**',
				'src/lib/ui/history.test.ts',
				'src/test/fixtures/albert-heijn-products.ts',
				'scripts/browser/{network,seed}.mjs'
			],
			dictionaries: ['nl-nl']
		},
		{
			filename: ['**/*.test.ts'],
			ignoreWords: [
				'Boops',
				'ftyx',
				'brussel',
				'damme',
				'frobnicate',
				'Keepgoing',
				'mywww',
				'Mxyz',
				'ogtitle',
				'recipesque',
				'seriouseats',
				'shesha',
				'Slowcooker',
				'soupa',
				'truely',
				'Xtitle'
			]
		},
		{
			filename: ['src/lib/server/import/to-cooklang.ts'],
			ignoreWords: ['ches', 'sses']
		},
		{
			filename: ['scripts/browser/network.mjs'],
			ignoreWords: ['picnicinternational']
		}
	],
	import: ['@cspell/dict-nl-nl/cspell-ext.json']
});

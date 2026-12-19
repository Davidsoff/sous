import { ESLint, type Linter } from 'eslint';
import { expect, test } from 'vitest';
import { plugin } from './eslint-plugin';

// The tests lint fixture source text with the ESLint config of the repository.
// Vitest imports the config, so that the config uses the plugin module that Stryker mutates.
// A path in a variable keeps the type check out of the JavaScript config.
const CONFIG_PATH = '../eslint.config.js';
const { default: config } = (await import(CONFIG_PATH)) as { default: Linter.Config[] };
// The fixture is not a file on disk, so the TypeScript project service cannot give it type information.
const RULE = 'sous/coverage-ignore-reason';
const eslint = new ESLint({
	overrideConfigFile: true,
	overrideConfig: [...config, { languageOptions: { parserOptions: { projectService: false } } }],
	ruleFilter: ({ ruleId }) => ruleId === RULE
});

async function lint(code: string, filePath = 'src/lib/fixture.ts') {
	const results = await eslint.lintText(code, { filePath });
	return results.flatMap(({ messages }) => messages.map(({ ruleId, line, message }) => ({ ruleId, line, message })));
}

const message = (hint: string) => `Give a reason for the coverage ignore hint: write "${hint} -- <reason>".`;

// Each comment goes on its own line, so that the line of a message names the comment.
async function lintComments(comments: string[]) {
	const messages = await lint(comments.map((comment) => `${comment}\nexport {};\n`).join(''));
	return messages.map(({ ruleId, line, message: text }) => ({ ruleId, comment: comments[(line - 1) / 2], message: text }));
}

const HINTS = ['v8', 'c8', 'istanbul', 'node:coverage'].flatMap((prefix) =>
	['next', 'if', 'else', 'start', 'stop', 'file'].map((form) => `${prefix} ignore ${form}`)
);

test('lint fails on each coverage ignore hint with no reason', async () => {
	// The config of the repository must use this plugin module, or the mutants of Stryker do not reach ESLint.
	expect(config.filter(({ plugins }) => plugins?.sous === plugin)).toHaveLength(1);
	expect(await lintComments(HINTS.map((hint) => `/* ${hint} */`))).toEqual(
		HINTS.map((hint) => ({ ruleId: RULE, comment: `/* ${hint} */`, message: message(hint) }))
	);
});

test('lint passes on each coverage ignore hint with a reason', async () => {
	expect(await lintComments(HINTS.map((hint) => `/* ${hint} -- the reason */`))).toEqual([]);
});

test('lint finds a hint in any comment and needs " -- " and text after the hint', async () => {
	const failing = {
		'// v8 ignore next': 'v8 ignore next',
		'/** v8 ignore next */': 'v8 ignore next',
		'/* v8  ignore  next */': 'v8  ignore  next',
		'/* v8 ignore */': 'v8 ignore',
		'/* The next line: v8 ignore start */': 'v8 ignore start',
		'/* v8 ignore next -- */': 'v8 ignore next',
		'/* v8 ignore next --   */': 'v8 ignore next',
		'/* v8 ignore next because of the reason */': 'v8 ignore next',
		'/* v8 ignore next --reason */': 'v8 ignore next',
		'/* v8 ignore next-- reason */': 'v8 ignore next',
		'/* The reason -- v8 ignore next */': 'v8 ignore next'
	};
	const passing = [
		'// v8 ignore next -- the reason',
		'/* v8 ignore next --  the reason */',
		'// Ignore the next value.',
		'// v8 coverage of the next line'
	];
	expect(await lintComments([...passing, ...Object.keys(failing)])).toEqual(
		Object.entries(failing).map(([comment, hint]) => ({ ruleId: RULE, comment, message: message(hint) }))
	);
});

test('lint fails on a hint with no reason in a Svelte component', async () => {
	const code = '<script lang="ts">\n\t/* v8 ignore next */\n\tconst one = 1;\n</script>\n\n<p>{one}</p>\n';
	expect(await lint(code, 'src/lib/components/Fixture.svelte')).toEqual([{ ruleId: RULE, line: 2, message: message('v8 ignore next') }]);
});

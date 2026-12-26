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
const STATE_RULE = 'sous/no-module-state';
const eslint = new ESLint({
	overrideConfigFile: true,
	overrideConfig: [...config, { languageOptions: { parserOptions: { projectService: false } } }],
	ruleFilter: ({ ruleId }) => [RULE, STATE_RULE].includes(ruleId)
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

test('lint finds each coverage ignore hint in any comment, also in a Svelte component, and needs " -- " and text after it', async () => {
	// The config of the repository must use this plugin module, or the mutants of Stryker do not reach ESLint.
	expect(config.filter(({ plugins }) => Object.is(plugins?.['sous'], plugin))).toHaveLength(1);
	expect(await lintComments(HINTS.map((hint) => `/* ${hint} */`))).toEqual(
		HINTS.map((hint) => ({ ruleId: RULE, comment: `/* ${hint} */`, message: message(hint) }))
	);
	expect(await lintComments(HINTS.map((hint) => `/* ${hint} -- the reason */`))).toEqual([]);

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

	const code = '<script lang="ts">\n\t/* v8 ignore next */\n\tconst one = 1;\n</script>\n\n<p>{one}</p>\n';
	expect(await lint(code, 'src/lib/components/Fixture.svelte')).toEqual([{ ruleId: RULE, line: 2, message: message('v8 ignore next') }]);
});

test('lint finds an unused disable comment in the markup of a Svelte component', async () => {
	const markup = new ESLint({
		overrideConfigFile: true,
		overrideConfig: [...config, { languageOptions: { parserOptions: { projectService: false } } }],
		ruleFilter: ({ ruleId }) => ['svelte/comment-directive', 'svelte/no-at-html-tags'].includes(ruleId)
	});
	const comment = '<!-- eslint-disable-next-line svelte/no-at-html-tags -- a reason -->';
	const lines = ['<script lang="ts">', '\tconst one = 1;', '</script>', '', comment, '<p>{one}</p>', comment, '<p>{@html one}</p>', ''];
	const [result] = await markup.lintText(lines.join('\n'), { filePath: 'src/lib/components/Fixture.svelte' });
	expect(result?.messages).toMatchObject([{ ruleId: 'svelte/comment-directive', line: 5 }]);
});

// The lookup rule needs type information. The default project of the project service gives it to the fixture path.
const LOOKUP_RULE = 'sous/no-plain-object-lookup';
const LOOKUP_FIXTURE = 'tooling/lookup-fixture.ts';
const typedEslint = new ESLint({
	overrideConfigFile: true,
	overrideConfig: [...config, { languageOptions: { parserOptions: { projectService: { allowDefaultProject: [LOOKUP_FIXTURE] } } } }],
	ruleFilter: ({ ruleId }) => ruleId === LOOKUP_RULE
});

// Each case is one line of the fixture, after the declarations.
async function lintLookups(declarations: string, cases: string[]) {
	const header = declarations.split('\n').length;
	const results = await typedEslint.lintText(`${declarations}\n${cases.join('\n')}\n`, { filePath: LOOKUP_FIXTURE });
	return results.flatMap(({ messages }) =>
		messages.map(({ ruleId, line, message: text }) => ({ ruleId, lookup: cases[line - header - 1], message: text }))
	);
}

const LOOKUP_MESSAGE =
	'A lookup by a string key on a plain object also finds the members of Object.prototype, for example "toString". Use a Map, or check the key with Object.hasOwn.';

test('lint reports a lookup by a string key on a plain object, but not on a Map or a null-prototype object, by a literal key, for a write or after Object.hasOwn', async () => {
	const declarations = [
		'declare const record: Record<string, number>;',
		'declare const key: string;',
		"declare const known: 'a' | 'b';",
		'declare function defined<T>(value: T | undefined): T;',
		'declare const map: Map<string, number>;',
		'const bare: Record<string, number> = Object.create(null);',
		'const cast = Object.create(null) as Record<string, number>;',
		'let copy: number | undefined;',
		'declare const holder: { record: Record<string, number> };',
		'declare const loose: any;',
		'declare const mixedKey: string | number;',
		'const literal: Record<string, number> = {};',
		'const spaced: Record<string, number> = Object.create( null );',
		"const quoted = Object['create'](null) as Record<string, number>;",
		'const zero: Record<string, number> = Object.create(0);',
		'const assigned: Record<string, number> = Object.assign(null);',
		'declare const Factory: { create(prototype: null): Record<string, number>; hasOwn(object: object, key: string): boolean };',
		'const made = Factory.create(null);',
		'declare function make(prototype: null): Record<string, number>;',
		'const called = make(null);'
	].join('\n');
	const reported = [
		'record[key];',
		'defined(record[key]);',
		'record[key] += 1;',
		'copy = record[key];',
		'holder.record[key];',
		'record[mixedKey];',
		'literal[key];',
		'localStorage[key];',
		'(function lookup(parameter: Record<string, number>) { return parameter[key]; });',
		'Object.hasOwn(record, key) ? 0 : record[key];',
		'Object.hasOwn(record, known) ? record[key] : 0;',
		'Object.hasOwn(bare, key) ? record[key] : 0;',
		'Object.hasOwn(record, key) || record[key];',
		'if (Object.hasOwn(record, key)) 0; else record[key];',
		'zero[key];',
		'assigned[key];',
		'made[key];',
		'Factory.hasOwn(record, key) ? record[key] : 0;',
		"Object['keys'](record, key) ? record[key] : 0;",
		'Object.hasOwn(record) ? record[key] : 0;',
		'Object.hasOwn() ? record[key] : 0;',
		'called[key];',
		'defined(record) ? record[key] : 0;',
		'key in record ? record[key] : 0;'
	];
	const passing = [
		'map.get(key);',
		'bare[key];',
		'cast[key];',
		'record[known];',
		"record['a'];",
		'record[0];',
		'loose[key];',
		'record[key] = 1;',
		'Object.hasOwn(record, key) ? record[key] : 0;',
		'Object.hasOwn(record, key) && defined(record[key]);',
		'if (Object.hasOwn(record, key)) { record[key]; }',
		'spaced[key];',
		'quoted[key];',
		'Object.hasOwn( record ,key ) ? record[ key ] : 0;',
		"Object['hasOwn'](record, key) ? record[key] : 0;",
		'Object.hasOwn(holder.record, key) ? holder . record[key] : 0;',
		'Object.hasOwn(record, /* the key */ key) && defined(record[key]);'
	];
	expect(await lintLookups(declarations, [...passing, ...reported])).toEqual(
		reported.map((lookup) => ({ ruleId: LOOKUP_RULE, lookup, message: LOOKUP_MESSAGE }))
	);
	// The project service builds the default project on the first typed lint, which takes seconds.
}, 30_000);

const STATE_MESSAGE =
	'Module-level state is one instance for all requests and components. Put the state in a class, and provide an instance through context, as src/lib/ui/current-weeks.svelte.ts does.';

// Each case is one line. The script tags do not add a line before the first case.
async function lintState(cases: string[], filePath: string, [open, close] = ['', '']) {
	const messages = await lint(`${open}${cases.join('\n')}\n${close}`, filePath);
	return messages.map(({ ruleId, line, message: text }) => ({ ruleId, code: cases[line - 1], message: text }));
}

test('lint reports state at module level and a module-level instance of a class with a state field, in rune files and module scripts', async () => {
	const passing = [
		'class Public { value = $state(0); }',
		'class Private { #value = $state.raw<string | null>(null); }',
		'class Cast { value = $state(0) as number; }',
		'class Assigned { value: number; constructor() { this.value = $state(0); } }',
		'const Expression = class { value = $state(0); };',
		'class Plain { value = 0; read() { let local = $state(0) as number; return local; } }',
		'const plain = new Plain();',
		'const date = new Date();',
		'const unknown = new Unknown();',
		'const member = new holder.Public();',
		'class Outer { inner = new Public(); }',
		'const outer = new Outer();',
		'function create() { const count = $state(0); return [count, new Public()]; }',
		'const snapshot = $state.snapshot(plain);',
		'const total = $derived(1);'
	];
	const reported = [
		'let count = $state(0);',
		'export const list = $state.raw([]);',
		'const cast = $state(null) as string | null;',
		'{ let block = $state(0); }',
		'const first = new Public();',
		'export const second = new Private();',
		'const third = new Cast();',
		'const fourth = new Assigned();',
		'const fifth = new Expression();',
		'const nested = { value: new Public() };',
		'export default new Public();'
	];
	const cases = [...passing, ...reported];
	const expected = reported.map((code) => ({ ruleId: STATE_RULE, code, message: STATE_MESSAGE }));
	const component = 'src/lib/components/Fixture.svelte';
	expect(await lintState(cases, 'src/lib/ui/fixture.svelte.ts')).toEqual(expected);
	// Svelte does not allow a default export in a module script.
	expect(await lintState(cases.slice(0, -1), component, ['<script module lang="ts">', '</script>'])).toEqual(expected.slice(0, -1));

	// The script of a component instance and the markup run once for each component.
	const instance = ['class Public { value = $state(0); }', 'let count = $state(0);', 'const first = new Public();'];
	expect(await lintState(instance, component, ['<script lang="ts">', '</script>\n{new Public().value}'])).toEqual([]);
	expect(await lintState(cases, 'src/test/fixture.svelte.ts')).toEqual([]);
});

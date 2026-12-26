import { expect, test } from 'vitest';
import { agentTestProblems } from './agent-tests';

const files = [
	'src/routes/+page.svelte',
	'src/routes/page.agent.svelte.test.ts',
	'src/routes/plan/[week]/+page.svelte',
	'src/routes/plan/[week]/page.agent.svelte.test.ts',
	'src/routes/plan/[week]/Day.svelte',
	'src/routes/plan/[week]/Day.agent.svelte.test.ts',
	'src/lib/Icon.svelte',
	'src/lib/Icon.svelte.test.ts'
];
const exceptions = ['src/lib/Icon.svelte'];
const without = (file: string) => files.filter((name) => name !== file);

test('each Svelte file has an agent test or is an exception', () => {
	expect(agentTestProblems(files, exceptions)).toEqual([]);
});

test.each([
	['a page', 'src/routes/plan/[week]/+page.svelte', 'src/routes/plan/[week]/page.agent.svelte.test.ts'],
	['a component beside a page with an agent test', 'src/routes/plan/[week]/Day.svelte', 'src/routes/plan/[week]/Day.agent.svelte.test.ts']
])('%s without an agent test is a problem', (_name, file, agentTest) => {
	expect(agentTestProblems(without(agentTest), exceptions)).toEqual([`${file} has no agent test. Write ${agentTest}.`]);
});

test('a component test is not an agent test', () => {
	expect(agentTestProblems(files, [])).toEqual(['src/lib/Icon.svelte has no agent test. Write src/lib/Icon.agent.svelte.test.ts.']);
});

test('an exception that is no longer necessary is a problem', () => {
	expect(agentTestProblems([...files, 'src/lib/Icon.agent.svelte.test.ts'], exceptions)).toEqual([
		'src/lib/Icon.svelte has an agent test now. Remove its exception.'
	]);
	expect(agentTestProblems(without('src/lib/Icon.svelte'), exceptions)).toEqual([
		'src/lib/Icon.svelte does not exist. Remove its exception.'
	]);
});

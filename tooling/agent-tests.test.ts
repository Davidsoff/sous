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

test('a page without an agent test is a problem', () => {
	expect(agentTestProblems(without('src/routes/plan/[week]/page.agent.svelte.test.ts'), exceptions)).toEqual([
		'src/routes/plan/[week]/+page.svelte has no agent test. Write src/routes/plan/[week]/page.agent.svelte.test.ts.'
	]);
});

test('an exception that is no longer necessary is a problem', () => {
	expect(agentTestProblems([...files, 'src/lib/Icon.agent.svelte.test.ts'], exceptions)).toEqual([
		'src/lib/Icon.svelte has an agent test now. Remove its exception.'
	]);
	expect(agentTestProblems(without('src/lib/Icon.svelte'), exceptions)).toEqual([
		'src/lib/Icon.svelte does not exist. Remove its exception.'
	]);
});

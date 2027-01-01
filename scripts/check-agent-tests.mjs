// Fails if a page or a component has no agent test next to it, or if an exception is no longer necessary.
import { globSync } from 'node:fs';
import { agentTestProblems } from '../tooling/agent-tests.ts';

/**
Each Svelte file that needs no agent test, with the reason.
@type {Record<string, string>}
*/
const exceptions = {
	'src/lib/components/Icon.svelte': 'It shows only a hidden decoration, so its agent snapshot is always empty.'
};

// The Svelte files in src/test are helpers of the tests.
const files = globSync('src/**/*.{svelte,agent.svelte.test.ts}', { exclude: ['src/test/**'] });
const problems = agentTestProblems(files, Object.keys(exceptions));
for (const problem of problems) console.error(problem);
if (problems.length > 0) {
	console.error('check-agent-tests: "How to test a page" in docs/page-tests.md tells how to write an agent test.');
	process.exit(1);
}
console.log('check-agent-tests: each page and each component has an agent test, except:');
for (const [file, reason] of Object.entries(exceptions)) console.log(`${file}: ${reason}`);

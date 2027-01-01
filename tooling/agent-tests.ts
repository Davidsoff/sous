// The agent test of a Svelte file is next to it: page.agent.svelte.test.ts for +page.svelte, Thing.agent.svelte.test.ts for Thing.svelte.
const agentTestOf = (file: string) => file.replace('/+', '/').replace(/svelte$/v, 'agent.svelte.test.ts');

// The problems of the files: a Svelte file without an agent test, and an exception that is no longer necessary.
export function agentTestProblems(files: string[], exceptions: string[]): string[] {
	const present = new Set(files);
	const missing = files
		.filter((file) => file.endsWith('.svelte') && !present.has(agentTestOf(file)) && !exceptions.includes(file))
		.map((file) => `${file} has no agent test. Write ${agentTestOf(file)}.`);
	const unnecessary = exceptions
		.filter((file) => !present.has(file) || present.has(agentTestOf(file)))
		.map((file) => `${file} ${present.has(file) ? 'has an agent test now' : 'does not exist'}. Remove its exception.`);
	return [...missing, ...unnecessary];
}

import { render } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import ServingsInput from './ServingsInput.svelte';

const agent = createAgent({ allow: () => true });

test('an agent can set the servings', async () => {
	const onCommit = vi.fn();
	render(ServingsInput, { value: 2, label: 'Servings for Soup', onCommit });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toContain('Servings for Soup');

	const result = await agent.act({ steps: [{ ref: 'Servings for Soup', action: 'setValue', args: [6] }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(agent.snapshot().find((entry) => entry.label === 'Servings for Soup')?.['value']).toBe(6);
});

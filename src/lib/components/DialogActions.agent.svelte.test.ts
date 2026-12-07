import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import Host from '../../test/fixtures/DialogActionsHost.svelte';

const agent = createAgent({ allow: () => true });

test('an agent can confirm a dialog with its footer', async () => {
	const action = vi.fn(async () => {});
	render(Host, { action });
	await screen.findByRole('dialog', { name: 'Rename the meal' });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toContain('Rename the meal');

	const result = await agent.act({ steps: [{ ref: 'Rename the meal', action: 'press', args: ['Rename'] }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(action).toHaveBeenCalledTimes(1);
	await waitFor(() => {
		expect(screen.queryByRole('dialog')).toBeNull();
	});
});

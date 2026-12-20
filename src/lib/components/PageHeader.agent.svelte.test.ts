import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import Host from '../../test/fixtures/PageHeaderHost.svelte';
import { recordFollowedLinks } from '../../test/follow';

const agent = createAgent();

const followed = recordFollowedLinks();

test('an agent reads the page title and follows a header action', async () => {
	render(Host);

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toEqual(['Add']);
	expect(screen.getByRole('heading', { level: 1, name: 'Pantry' })).toBeTruthy();
	expect(document.title).toBe('Pantry · Sous');
	expect(screen.getByText('What you have at home')).toBeTruthy();
	expect(screen.getByRole('link', { name: 'Add' }).parentElement?.hasAttribute('data-print-hide')).toBe(true);

	const result = await agent.act({ steps: [{ ref: 'Add', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['/new']);
});

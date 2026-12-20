import { render } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { afterEach, expect, test, vi } from 'vitest';
import SyncIndicator from './SyncIndicator.svelte';
import { recordFollowedLinks } from '../../test/follow';

const agent = createAgent();

const followed = recordFollowedLinks();
afterEach(() => {
	vi.unstubAllGlobals();
});

test('an agent reads the sync state and follows it to the settings', async () => {
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => Response.json({ remote: true, lastError: null, pendingChanges: 0, syncing: false }))
	);
	render(SyncIndicator, { sync: { remote: true, lastError: null, pendingChanges: 2, syncing: false } });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toEqual(['2 changes pending']);

	const result = await agent.act({ steps: [{ ref: '2 changes pending', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['/settings']);
});

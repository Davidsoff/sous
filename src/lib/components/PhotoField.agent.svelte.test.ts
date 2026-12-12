import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import PhotoField from './PhotoField.svelte';

const agent = createAgent({ allow: () => true });

test('an agent can choose a photo in place of the imported one', async () => {
	const props = $state({
		image: null,
		maxImageBytes: 2 * 1024 * 1024,
		photos: [] as File[],
		remotePhoto: 'https://example.com/tea.jpg'
	});
	render(PhotoField, props);

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Photo', 'Skip the imported photo']) expect(labels).toContain(label);

	const file = new File(['pixels'], 'tea.png', { type: 'image/png' });
	const result = await agent.act({ steps: [{ ref: 'Photo', action: 'addFiles', args: [[file]] }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(props.photos).toEqual([file]);
	const list = await screen.findByRole('list', { name: 'New photo' });
	expect(list.textContent).toContain('tea.png');
	expect(screen.queryByRole('button', { name: 'Skip the imported photo' })).toBeNull();
});

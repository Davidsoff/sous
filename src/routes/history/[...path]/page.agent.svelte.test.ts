import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import Page from './+page.svelte';
import { history, older, pageData, revisions } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	toast.dismiss();
});

let isApprove = false;
const agent = createAgent({ allow: (step) => !step.confirm || isApprove });

test('an agent can open an old version and, with a person’s approval, restore it', async () => {
	const fetch = vi.fn(async (url: string, init?: RequestInit) => (init?.method === 'PUT' ? Response.json({}) : revisions(url)));
	vi.stubGlobal('fetch', fetch);
	const data = pageData();
	render(OverlayHost);
	render(Page, { data, params: { path: data.path }, form: undefined });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Back to recipe', 'Versions']) expect(labels, `${label} is missing from the snapshot`).toContain(label);

	const open = await agent.act({ steps: [{ ref: 'Versions', action: 'setValue', args: [history[1].hash] }] });
	expect(open.ok, open.error?.message).toBe(true);
	await screen.findByRole('button', { name: 'Restore this version' });

	const restore = {
		steps: [
			{ ref: 'Restore this version', action: 'press' },
			{ ref: 'Restore Pancakes to this version?', action: 'press', args: ['Yes, restore'] }
		]
	};
	isApprove = false;
	const refused = await agent.act(restore);
	expect(refused.ok).toBe(false);
	expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);

	isApprove = true;
	const result = await agent.act(restore);
	expect(result.ok, result.error?.message).toBe(true);
	await waitFor(() => {
		expect(kit.navigate).toHaveBeenCalledWith('/recipes/Breakfast/Pancakes');
	});
	const put = fetch.mock.calls.find(([, init]) => init?.method === 'PUT') as unknown as [string, RequestInit];
	expect(put[0]).toBe('/api/recipes/Breakfast/Pancakes');
	expect(JSON.parse(put[1].body as string)).toEqual({ text: older, message: 'Restore Breakfast/Pancakes to bbbbbbb' });
	expect(await screen.findByText('Restored Pancakes to version bbbbbbb')).toBeTruthy();

	const clear = await agent.act({ steps: [{ ref: 'Versions', action: 'clear' }] });
	expect(clear.ok, clear.error?.message).toBe(true);
	expect(screen.getByText('Choose a version to see it and what has changed since.')).toBeTruthy();
});

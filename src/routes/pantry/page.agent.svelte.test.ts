import { render, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import Page from './+page.svelte';
import { pantryData } from './fixtures';
import type { PageProps } from './$types';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	toast.dismiss();
});

let approve = false;
const agent = createAgent({ allow: (step) => !step.confirm || approve });

function show() {
	render(OverlayHost);
	render(Page, { data: pantryData(), params: {}, form: undefined } as unknown as PageProps);
}

function body(fetch: ReturnType<typeof vi.fn>) {
	return JSON.parse((fetch.mock.calls[0] as unknown as [string, { body: string }])[1].body);
}

test('an agent can add an item to the pantry', async () => {
	const fetch = vi.fn(async () => Response.json({}));
	vi.stubGlobal('fetch', fetch);
	show();

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Add item', 'Filter', 'Actions for Milk', 'Actions for Butter', 'Actions for Rice']) {
		expect(labels, `${label} is missing from the snapshot`).toContain(label);
	}

	const result = await agent.act({
		steps: [
			{ ref: 'Add item', action: 'press' },
			{ ref: 'Name', action: 'setValue', args: ['Oats'] },
			{ ref: 'Section', action: 'setValue', args: ['cupboard'] },
			{ ref: 'Quantity', action: 'setValue', args: ['1 kg'] },
			{ ref: 'Running low at', action: 'setValue', args: ['200 g'] },
			{ ref: 'Expires', action: 'setValue', args: ['2027-03-01'] },
			{ ref: 'Save item', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	await waitFor(() => expect(kit.refresh).toHaveBeenCalled());
	expect(fetch).toHaveBeenCalledWith('/api/pantry', expect.objectContaining({ method: 'POST' }));
	expect(body(fetch)).toEqual({
		action: 'save',
		item: { name: 'Oats', section: 'cupboard', quantity: '1%kg', low: '200%g', expire: '01.03.2027', bought: null },
		original: null
	});
});

test('an agent needs a person to delete an item', async () => {
	const fetch = vi.fn(async () => Response.json({}));
	vi.stubGlobal('fetch', fetch);
	show();

	const remove = {
		steps: [
			{ ref: 'Actions for Rice', action: 'press', args: ['Delete'] },
			{ ref: 'Remove Rice from the pantry?', action: 'press', args: ['Remove from pantry'] }
		]
	};
	approve = false;
	expect((await agent.act(remove)).ok).toBe(false);
	expect(fetch).not.toHaveBeenCalled();

	approve = true;
	const result = await agent.act(remove);
	expect(result.ok, result.error?.message).toBe(true);
	await waitFor(() => expect(kit.refresh).toHaveBeenCalled());
	expect(body(fetch)).toEqual({ action: 'delete', name: 'Rice', section: 'cupboard' });
});

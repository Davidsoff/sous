import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Page from './+page.svelte';
import { pantryData } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 5, 12) });
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	toast.dismiss();
});

let isApprove = false;
const agent = createAgent({ allow: (step) => !step.confirm || isApprove });

function show() {
	render(OverlayHost);
	render(Page, { data: pantryData(), params: {}, form: undefined });
}

function body(fetch: ReturnType<typeof vi.fn>): unknown {
	const [, init] = fetch.mock.calls[0] as [string, { body: string }];
	return JSON.parse(init.body);
}

// The first test renders the page cold and runs 7 agent steps: about 1.5 s alone, over 5 s on a loaded machine.
test('an agent can add an item to the pantry', { timeout: 20_000 }, async () => {
	const fetch = vi.fn(async () => Response.json({}));
	vi.stubGlobal('fetch', fetch);
	show();

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Add item', 'Filter', 'Actions for Milk', 'Actions for Butter', 'Actions for Rice']) {
		expect(labels, `${label} is missing from the snapshot`).toContain(label);
	}
	const row = (label: string) => entries.find((entry) => entry.label === label)?.row;
	expect(row('Actions for Butter')).toContain('Use by Monday 7 December');
	expect(row('Actions for Milk')).not.toContain('Use by');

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
	await waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	expect(fetch).toHaveBeenCalledWith('/api/pantry', expect.objectContaining({ method: 'POST' }));
	expect(body(fetch)).toEqual({
		action: 'save',
		item: { name: 'Oats', section: 'cupboard', quantity: '1%kg', low: '200%g', expire: '01.03.2027', bought: null },
		original: null
	});
	expect(await screen.findByText('Added Oats to the pantry')).toBeTruthy();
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
	isApprove = false;
	const refused = await agent.act(remove);
	expect(refused.ok).toBe(false);
	expect(fetch).not.toHaveBeenCalled();

	isApprove = true;
	const result = await agent.act(remove);
	expect(result.ok, result.error?.message).toBe(true);
	await waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	expect(body(fetch)).toEqual({ action: 'delete', name: 'Rice', section: 'cupboard' });
	expect(await screen.findByText('Removed Rice from the pantry')).toBeTruthy();
});

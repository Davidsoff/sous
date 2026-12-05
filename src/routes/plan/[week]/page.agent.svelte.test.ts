import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Page from './+page.svelte';
import { pageProps } from './test-data';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

let fetch: ReturnType<typeof vi.fn>;
beforeEach(() => {
	fetch = vi.fn(async () => Response.json({ ok: true }));
	vi.stubGlobal('fetch', fetch);
	kit.refresh.mockClear();
});
afterEach(() => {
	toast.dismiss();
	vi.unstubAllGlobals();
});

let approve = false;
const agent = createAgent({ allow: (step) => !step.confirm || approve });

function lastBody(): unknown {
	const [, init] = fetch.mock.calls.at(-1) as [string, RequestInit];
	return JSON.parse(String(init.body));
}

test('an agent can plan a recipe for a day', async () => {
	render(OverlayHost);
	render(Page, pageProps());

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of [
		'Add meal on Monday',
		'Add meal on Tuesday',
		'Add meal on Sunday',
		'Actions for Pasta on Tuesday',
		'Add this week to shopping list',
		'Previous week',
		'This week',
		'Next week'
	]) {
		expect(labels, `${label} is missing from the snapshot`).toContain(label);
	}

	const result = await agent.act({
		steps: [
			{ ref: 'Add meal on Tuesday', action: 'press' },
			{ ref: 'Recipe', action: 'setValue', args: ['Tomato soup'] },
			{ ref: 'Servings', action: 'setValue', args: [6] },
			{ ref: 'Meal', action: 'setValue', args: ['Lunch'] },
			{ ref: 'Add to plan', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(fetch).toHaveBeenCalledWith('/api/plan', expect.objectContaining({ method: 'POST' }));
	expect(lastBody()).toEqual({ action: 'add', date: '2026-12-01', label: 'Lunch', path: 'Soup', quantity: '6%servings' });
	await waitFor(() => expect(kit.refresh).toHaveBeenCalled());
});

test('an agent can move a meal, and removing one needs the person', async () => {
	render(OverlayHost);
	render(Page, pageProps());

	const move = await agent.act({
		steps: [
			{ ref: 'Actions for Pasta on Tuesday', action: 'press', args: ['Move to another day'] },
			{ ref: 'New date', action: 'setValue', args: ['2026-12-04'] },
			{ ref: 'Move meal', action: 'press' }
		]
	});
	expect(move.ok, move.error?.message).toBe(true);
	expect(lastBody()).toEqual({ action: 'move', date: '2026-12-01', meal: 0, entry: 0, toDate: '2026-12-04', toLabel: 'Dinner' });
	await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Move Pasta' })).toBeNull());

	fetch.mockClear();
	const remove = await agent.act({ steps: [{ ref: 'Actions for Bread on Tuesday', action: 'press', args: ['Remove'] }] });
	expect(remove.ok, remove.error?.message).toBe(true);
	const confirm = { steps: [{ ref: 'Remove from plan', action: 'press' }] };
	expect((await agent.act(confirm)).ok).toBe(false);
	expect(fetch).not.toHaveBeenCalled();
	approve = true;
	const confirmed = await agent.act(confirm);
	expect(confirmed.ok, confirmed.error?.message).toBe(true);
	await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
	expect(lastBody()).toEqual({ action: 'remove', date: '2026-12-01', meal: 1, entry: 0 });
});

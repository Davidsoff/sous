import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import Page from './+page.svelte';
import type { PageProps } from './$types';
import { pageData, shoppingView } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	vi.unstubAllGlobals();
	toast.dismiss();
});

let approve = false;
const agent = createAgent({ allow: (step) => !step.confirm || approve });

test('an agent can check off an item, add one and change servings', async () => {
	const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
		const view = shoppingView();
		if (JSON.parse(String(init?.body)).action === 'check') view.groups[0].rows[1].checked = true;
		return Response.json(view);
	});
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	render(Page, { data: pageData(), params: {}, form: undefined } as unknown as PageProps);

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of [
		'Potatoes',
		'Carrots',
		'Actions for Potatoes',
		'Add items',
		'Add to list',
		'Hide checked',
		'Servings for Beef stew',
		'Remove Beef stew',
		'Open Week 49, 2026 in planner',
		'Remove checked',
		'Clear list'
	]) {
		expect(labels, `${label} is missing from the snapshot`).toContain(label);
	}

	const result = await agent.act({
		steps: [
			{ ref: 'Potatoes', action: 'setChecked', args: [true] },
			{ ref: 'Add items', action: 'setValue', args: ['6 eggs'] },
			{ ref: 'Add to list', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
	const bodies = fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
	expect(bodies).toEqual([
		{ action: 'check', names: ['Potatoes'], checked: true },
		{ action: 'add-items', items: ['6 eggs'] }
	]);
	expect(kit.refresh).toHaveBeenCalled();

	const servings = await agent.act({ steps: [{ ref: 'Servings for Beef stew', action: 'setValue', args: [8] }] });
	expect(servings.ok, servings.error?.message).toBe(true);
	await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
	expect(JSON.parse(String(fetch.mock.calls[2][1]?.body))).toEqual({ action: 'update', index: 0, quantity: '8%servings' });

	const remove = await agent.act({ steps: [{ ref: 'Actions for Milk', action: 'press', args: ['Remove from list'] }] });
	expect(remove.ok, remove.error?.message).toBe(true);
	await waitFor(() => expect(fetch).toHaveBeenCalledTimes(4));
	expect(JSON.parse(String(fetch.mock.calls[3][1]?.body))).toEqual({ action: 'remove-items', names: ['milk'] });
});

test('an agent needs a person to clear the list', async () => {
	const fetch = vi.fn(async () => Response.json(shoppingView({ entries: [], groups: [] })));
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	render(Page, { data: pageData(), params: {}, form: undefined } as unknown as PageProps);

	const opened = await agent.act({ steps: [{ ref: 'Clear list', action: 'press' }] });
	expect(opened.ok, opened.error?.message).toBe(true);
	const clear = { steps: [{ ref: 'Clear the shopping list?', action: 'press', args: ['Clear everything'] }] };
	expect((await agent.act(clear)).ok).toBe(false);
	expect(fetch).not.toHaveBeenCalled();

	approve = true;
	const confirmed = await agent.act(clear);
	expect(confirmed.ok, confirmed.error?.message).toBe(true);
	await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
	expect(await screen.findByRole('heading', { name: 'Your shopping list is empty' })).toBeTruthy();
});

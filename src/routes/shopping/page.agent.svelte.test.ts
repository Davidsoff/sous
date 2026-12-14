import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import Page from './+page.svelte';
import { atHomeView, pageData, shoppingView } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}), refreshSync: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	vi.unstubAllGlobals();
	toast.dismiss();
});

function bodyOf(call: [string, RequestInit?]): unknown {
	const body = call[1]?.body;
	return JSON.parse(typeof body === 'string' ? body : '');
}

let isApprove = false;
const agent = createAgent({ allow: (step) => !step.confirm || isApprove });

test('an agent can check off an item, add one and change servings', async () => {
	const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
		const view = shoppingView();
		if ((JSON.parse(typeof init?.body === 'string' ? init.body : '') as { action: string }).action === 'check')
			view.aisles[0].items[1].checked = true;
		return Response.json(view);
	});
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	render(Page, { data: pageData(), params: {}, form: undefined });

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
	await waitFor(() => {
		expect(fetch).toHaveBeenCalledTimes(2);
	});
	const bodies = fetch.mock.calls.map(([, init]) => JSON.parse(typeof init?.body === 'string' ? init.body : '') as unknown);
	expect(bodies).toEqual([
		{ action: 'check', names: ['Potatoes'], checked: true },
		{ action: 'add-items', items: ['6 eggs'] }
	]);
	expect(kit.refreshSync).toHaveBeenCalled();

	const servings = await agent.act({ steps: [{ ref: 'Servings for Beef stew', action: 'setValue', args: [8] }] });
	expect(servings.ok, servings.error?.message).toBe(true);
	await waitFor(() => {
		expect(fetch).toHaveBeenCalledTimes(3);
	});
	expect(bodyOf(fetch.mock.calls[2])).toEqual({ action: 'update', index: 0, quantity: '8%servings' });
});

test('an agent can open Already at home and check off a shopping item in it', async () => {
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) => {
		const view = atHomeView();
		view.atHome[0].checked = true;
		return Response.json(view);
	});
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	render(Page, { data: pageData(atHomeView()), params: {}, form: undefined });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	expect(labels).toContain('Already at home');
	expect(labels).not.toContain('Rice');

	const opened = await agent.act({ steps: [{ ref: 'Already at home', action: 'open' }] });
	expect(opened.ok, opened.error?.message).toBe(true);
	expect(screen.getByRole('button', { name: 'Already at home' }).getAttribute('aria-expanded')).toBe('true');
	const inside = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of inside) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(inside.map((entry) => entry.label)).toEqual(expect.arrayContaining(['Rice', 'Salt', 'Actions for Rice']));

	const checked = await agent.act({ steps: [{ ref: 'Rice', action: 'setChecked', args: [true] }] });
	expect(checked.ok, checked.error?.message).toBe(true);
	await waitFor(() => {
		expect(fetch).toHaveBeenCalledTimes(1);
	});
	expect(fetch).toHaveBeenCalledWith(
		'/api/shopping',
		expect.objectContaining({ body: JSON.stringify({ action: 'check', names: ['Rice'], checked: true }) })
	);
});

const removals = [
	{
		open: { ref: 'Remove checked', action: 'press' },
		dialog: 'Remove the checked items?',
		confirm: 'Remove checked items',
		body: { action: 'remove-checked' }
	},
	{
		open: { ref: 'Remove Beef stew', action: 'press' },
		dialog: 'Remove Beef stew from the list?',
		confirm: 'Remove from list',
		body: { action: 'remove', index: 0 }
	},
	{
		open: { ref: 'Actions for Milk', action: 'press', args: ['Remove from list'] },
		dialog: 'Remove Milk from the list?',
		confirm: 'Remove item',
		body: { action: 'remove-items', names: ['milk'] }
	}
];

for (const removal of removals) {
	test(`an agent needs a person to confirm: ${removal.dialog}`, async () => {
		isApprove = false;
		const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(shoppingView()));
		vi.stubGlobal('fetch', fetch);
		render(OverlayHost);
		render(Page, { data: pageData(), params: {}, form: undefined });

		const opened = await agent.act({ steps: [removal.open] });
		expect(opened.ok, opened.error?.message).toBe(true);
		const confirm = { steps: [{ ref: removal.dialog, action: 'press', args: [removal.confirm] }] };
		const refused = await agent.act(confirm);
		expect(refused.ok).toBe(false);
		expect(fetch).not.toHaveBeenCalled();

		isApprove = true;
		const confirmed = await agent.act(confirm);
		expect(confirmed.ok, confirmed.error?.message).toBe(true);
		await waitFor(() => {
			expect(fetch).toHaveBeenCalledTimes(1);
		});
		expect(bodyOf(fetch.mock.calls[0])).toEqual(removal.body);
	});
}

test('an agent needs a person to clear the list', async () => {
	isApprove = false;
	const fetch = vi.fn(async () => Response.json(shoppingView({ entries: [], aisles: [] })));
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	render(Page, { data: pageData(), params: {}, form: undefined });

	const opened = await agent.act({ steps: [{ ref: 'Clear list', action: 'press' }] });
	expect(opened.ok, opened.error?.message).toBe(true);
	const clear = { steps: [{ ref: 'Clear the shopping list?', action: 'press', args: ['Clear everything'] }] };
	const refused = await agent.act(clear);
	expect(refused.ok).toBe(false);
	expect(fetch).not.toHaveBeenCalled();

	isApprove = true;
	const confirmed = await agent.act(clear);
	expect(confirmed.ok, confirmed.error?.message).toBe(true);
	await waitFor(() => {
		expect(fetch).toHaveBeenCalledTimes(1);
	});
	expect(await screen.findByRole('heading', { name: 'Your shopping list is empty' })).toBeTruthy();
});

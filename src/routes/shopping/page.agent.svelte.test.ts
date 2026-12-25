import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import Page from './+page.svelte';
import { atHomeView, pageData, partlyLooseView, shoppingView } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}), refreshSync: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	vi.unstubAllGlobals();
	toast.dismiss();
});

function bodyOf(call: [string, (RequestInit | undefined)?]): unknown {
	const body = call[1]?.body;
	return JSON.parse(typeof body === 'string' ? body : '');
}

let isApprove = false;
// The sentences that a person was asked to approve.
const asked: string[] = [];
const agent = createAgent({
	allow: (step) => {
		if (step.confirm) asked.push(step.confirm);
		return !step.confirm || isApprove;
	}
});

test('an agent can check off an item, add one and change servings', async () => {
	const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
		const view = shoppingView();
		if ((JSON.parse(typeof init?.body === 'string' ? init.body : '') as { action: string }).action === 'check')
			view.aisles.at(0)!.items.at(1)!.checked = true;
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
		{ action: 'check', key: 'potatoes', checked: true },
		{ action: 'add-items', items: ['6 eggs'] }
	]);
	expect(kit.refreshSync).toHaveBeenCalled();

	const servings = await agent.act({ steps: [{ ref: 'Servings for Beef stew', action: 'setValue', args: [8] }] });
	expect(servings.ok, servings.error?.message).toBe(true);
	await waitFor(() => {
		expect(fetch).toHaveBeenCalledTimes(3);
	});
	expect(bodyOf(fetch.mock.calls.at(2)!)).toEqual({ action: 'update', index: 0, quantity: '8%servings' });
});

test('an agent can open Already at home and check off a shopping item in it', async () => {
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) => {
		const view = atHomeView();
		view.atHome.at(0)!.checked = true;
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
		expect.objectContaining({ body: JSON.stringify({ action: 'check', key: 'rice', checked: true }) })
	);
});

const removals = [
	{
		view: shoppingView(),
		open: { ref: 'Remove checked', action: 'press' },
		dialog: 'Remove the checked items you added by hand?',
		confirm: 'Remove checked items',
		sentence: 'Removes the checked items added by hand from the shopping list. Checked recipe and week menu ingredients stay.',
		body: { action: 'remove-checked' }
	},
	{
		view: shoppingView(),
		open: { ref: 'Remove Beef stew', action: 'press' },
		dialog: 'Remove Beef stew from the list?',
		confirm: 'Remove from list',
		sentence: 'Removes Beef stew and its ingredients from the shopping list',
		body: { action: 'remove', index: 0 }
	},
	{
		view: shoppingView(),
		open: { ref: 'Actions for Milk', action: 'press', args: ['Remove from list'] },
		dialog: 'Remove Milk from the list?',
		confirm: 'Remove item',
		sentence: 'Removes Milk from the shopping list',
		body: { action: 'remove-loose-item', key: 'milk' }
	},
	{
		view: partlyLooseView(),
		open: { ref: 'Actions for Potatoes', action: 'press', args: ['Remove from list'] },
		dialog: 'Remove the Potatoes you added by hand?',
		confirm: 'Remove item',
		sentence: 'Removes the Potatoes added by hand from the shopping list. The amount for Beef stew stays.',
		body: { action: 'remove-loose-item', key: 'potatoes' }
	}
];

for (const removal of removals) {
	test(`an agent needs a person to confirm: ${removal.dialog}`, async () => {
		isApprove = false;
		asked.length = 0;
		const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(shoppingView()));
		vi.stubGlobal('fetch', fetch);
		render(OverlayHost);
		render(Page, { data: pageData(removal.view), params: {}, form: undefined });

		const opened = await agent.act({ steps: [removal.open] });
		expect(opened.ok, opened.error?.message).toBe(true);
		const confirm = { steps: [{ ref: removal.dialog, action: 'press', args: [removal.confirm] }] };
		const refused = await agent.act(confirm);
		expect(refused.ok).toBe(false);
		expect(asked).toEqual([removal.sentence]);
		expect(fetch).not.toHaveBeenCalled();

		isApprove = true;
		const confirmed = await agent.act(confirm);
		expect(confirmed.ok, confirmed.error?.message).toBe(true);
		await waitFor(() => {
			expect(fetch).toHaveBeenCalledTimes(1);
		});
		expect(bodyOf(fetch.mock.calls.at(0)!)).toEqual(removal.body);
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

test('an agent sees the button of each supermarket that is on, and reads why it is off without a connection', async () => {
	const button = () => agent.snapshot().find((entry) => entry.label === 'Fill basket at Albert Heijn');
	const data = pageData();
	const { rerender } = render(Page, { data, params: {}, form: undefined });
	const link = screen.getByRole('link', { name: 'Fill basket at Albert Heijn' });
	expect(link.getAttribute('href')).toBe('/shopping/basket/albert-heijn');
	expect(button()?.actions).toContain('press');

	const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
	dispatchEvent(new Event('offline'));
	await waitFor(() => {
		expect(button()?.['disabled']).toBe(true);
	});
	const id = CSS.escape(link.getAttribute('aria-describedby') ?? '');
	expect(document.querySelector(`#${id}`)?.textContent).toBe('You’re offline. Reconnect to fill a basket.');
	expect(agent.snapshot().map((entry) => entry.label)).toContain('You’re offline. Reconnect to fill a basket.');

	await rerender({ data: { ...data, supermarkets: [] } });
	expect(button()).toBeUndefined();
	expect(screen.queryByText('You’re offline. Reconnect to fill a basket.')).toBeNull();
	onLine.mockRestore();
});

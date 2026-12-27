import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import { shoppingItem } from '../../test/fixtures/shopping-item';
import Page from './+page.svelte';
import { atHomeView, pageData, partlyLooseView, shoppingView } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}), refreshSync: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	vi.unstubAllGlobals();
	localStorage.clear();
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
	expect(bodyOf(fetch.mock.calls.at(2)!)).toEqual({ action: 'update', ref: 'stew', quantity: '8%servings' });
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
		body: { action: 'remove', ref: 'stew' }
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

const threeInBasket = {
	supermarket: 'albert-heijn',
	quantities: [{ value: { kind: 'number' as const, value: 3 }, unit: null, scalable: true }]
};

test('an agent reads what is in the basket of each supermarket apart from what is left to buy, and checks off an item', async () => {
	const onions = shoppingItem('Onions', { quantities: threeInBasket.quantities, inBasket: [threeInBasket] });
	const eggs = shoppingItem('Eggs', { sources: ['Cake'], inBasket: [{ ...threeInBasket, supermarket: 'jumbo' }, threeInBasket] });
	const view = shoppingView({ aisles: [{ name: 'Produce', items: [onions] }], inBasket: [eggs] });
	const { promise, resolve } = Promise.withResolvers<Response>();
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) => promise);
	vi.stubGlobal('fetch', fetch);
	const { rerender } = render(Page, { data: pageData(view), params: {}, form: undefined });
	expect(screen.getByText('1 of 1 left to buy')).toBeTruthy();
	const group = within(screen.getByRole('region', { name: 'In basket at Albert Heijn' }));
	expect(group.getAllByRole('listitem').map((row) => row.textContent.trim().replaceAll(/\s+/gv, ' '))).toEqual([
		'Eggs 3 · For Cake',
		'Onions 3 · The rest is left to buy'
	]);
	expect(group.getAllByRole('checkbox')).toHaveLength(1);
	expect(screen.getByRole('region', { name: 'In basket at jumbo' })).toBeTruthy();
	const labels = agent.snapshot().map((entry) => entry.label);
	expect(labels).toContain('Onions 3 · The rest is left to buy');
	const cleared = await agent.act({ steps: [{ ref: 'Clear list', action: 'press' }] });
	expect(cleared.ok, cleared.error?.message).toBe(true);
	expect(await screen.findByText(/It does not change the basket at the supermarket\.$/v)).toBeTruthy();
	await agent.act({ steps: [{ ref: 'Clear the shopping list?', action: 'press', args: ['Cancel'] }] });
	await waitFor(() => {
		expect(screen.queryByRole('alertdialog')).toBeNull();
	});

	const { ref } = agent.snapshot().find((entry) => entry.label === 'Eggs' && entry.component === 'checkbox')!;
	const checked = await agent.act({ steps: [{ ref, action: 'setChecked', args: [true] }] });
	expect(checked.ok, checked.error?.message).toBe(true);
	expect(group.getByRole('checkbox').getAttribute('aria-checked')).toBe('true');
	expect(bodyOf(fetch.mock.calls.at(0)!)).toEqual({ action: 'check', key: 'eggs', checked: true });
	resolve(Response.json(shoppingView()));
	await waitFor(() => {
		expect(screen.queryByRole('region', { name: 'In basket at Albert Heijn' })).toBeNull();
	});

	const salt = shoppingItem('Salt', { inBasket: [{ supermarket: 'albert-heijn', quantities: [] }] });
	await rerender({ data: pageData(shoppingView({ aisles: [], inBasket: [salt] })) });
	expect(await screen.findByText('Nothing is left to buy. The rest is in a basket.')).toBeTruthy();
	expect(screen.getByText('0 of 0 left to buy')).toBeTruthy();
});

test('an agent checks off the order of one supermarket that arrived, and puts an item back on the list', async () => {
	const jumbo = { ...threeInBasket, supermarket: 'jumbo' };
	const eggs = shoppingItem('Eggs', { inBasket: [threeInBasket] });
	const salt = shoppingItem('Salt', { inBasket: [jumbo] });
	const view = shoppingView({ inBasket: [eggs, salt] });
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ ...view, inBasket: [salt] }));
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	render(Page, { data: pageData(view), params: {}, form: undefined });
	const arrived = await agent.act({ steps: [{ ref: 'Order arrived at Albert Heijn', action: 'press' }] });
	expect(arrived.ok, arrived.error?.message).toBe(true);
	expect(await screen.findByText('The order from Albert Heijn arrived')).toBeTruthy();
	expect(bodyOf(fetch.mock.calls.at(0)!)).toEqual({ action: 'order-arrived', supermarket: 'albert-heijn' });
	expect(screen.queryByRole('region', { name: 'In basket at Albert Heijn' })).toBeNull();

	fetch.mockImplementation(async () => Response.json(shoppingView()));
	const steps = [{ ref: 'Actions for Salt in basket at jumbo', action: 'press', args: ['Put back on the list'] }];
	const putBack = await agent.act({ steps });
	expect(putBack.ok, putBack.error?.message).toBe(true);
	expect(await screen.findByText('Put Salt back on the list')).toBeTruthy();
	expect(bodyOf(fetch.mock.calls.at(1)!)).toEqual({ action: 'put-back', key: 'salt' });
	expect(screen.queryByRole('region', { name: 'In basket at jumbo' })).toBeNull();
	expect(kit.refreshSync).toHaveBeenCalled();
});

function showAgain() {
	cleanup();
	render(OverlayHost);
	render(Page, { data: pageData(), params: {}, form: undefined });
}

test('the shopping list asks about a fill whose links are all open, until the user answers or clears the list', async () => {
	isApprove = true;
	const question = 'Are the products in your basket at Albert Heijn?';
	const key = 'sous:open-fill:albert-heijn';
	const items = [{ key: 'milk', quantities: ['1%l'], optionalQuantities: [] }];
	const keep = (opened: number[]) => {
		localStorage.setItem(
			key,
			JSON.stringify({ links: [{ url: 'https://www.ah.nl/1', productIds: ['1'] }], opened, items: [{ ...items[0], productId: '1' }] })
		);
	};
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(shoppingView()));
	vi.stubGlobal('fetch', fetch);
	keep([]);
	showAgain();
	expect(screen.queryByText(question)).toBeNull();

	keep([1]);
	showAgain();
	expect(await screen.findByText(question)).toBeTruthy();
	const yes = await agent.act({ steps: [{ ref: 'Yes, mark as in basket', action: 'press' }] });
	expect(yes.ok, yes.error?.message).toBe(true);
	await waitFor(() => {
		expect(screen.queryByText(question)).toBeNull();
	});
	expect(fetch.mock.calls.at(0)?.at(0)).toBe('/api/supermarkets/albert-heijn');
	expect(bodyOf(fetch.mock.calls.at(0)!)).toEqual({ action: 'confirm', items });
	expect(kit.refresh).toHaveBeenCalled();
	expect(localStorage.getItem(key)).toBeNull();

	localStorage.setItem(key, 'null');
	showAgain();
	expect(await screen.findByRole('alert', { name: 'Sous lost the last fill at Albert Heijn' })).toBeTruthy();
	expect(localStorage.getItem(key)).toBeNull();

	keep([1]);
	showAgain();
	expect(await screen.findByText(question)).toBeTruthy();
	await agent.act({ steps: [{ ref: 'Clear list', action: 'press' }] });
	await agent.act({ steps: [{ ref: 'Clear the shopping list?', action: 'press', args: ['Clear everything'] }] });
	await waitFor(() => {
		expect(screen.queryByText(question)).toBeNull();
	});
	expect(localStorage.getItem(key)).toBeNull();
});

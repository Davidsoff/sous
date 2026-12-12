import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShoppingView } from '#lib/server/services/shopping.ts';
import Page from './+page.svelte';
import type { PageProps } from './$types';
import { atHomeView, pageData, shoppingView } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}), refreshSync: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	toast.dismiss();
});

type Reply = ShoppingView | Promise<Response> | { status: number; message: string };

function stubFetch(...replies: Reply[]) {
	const queue = [...replies];
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) => {
		const reply = queue.shift() ?? shoppingView();
		if (reply instanceof Promise) return reply;
		if ('status' in reply) return Response.json({ message: reply.message }, { status: reply.status });
		return Response.json(reply);
	});
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

function sent(fetch: ReturnType<typeof stubFetch>, call = 0) {
	const [url, init] = fetch.mock.calls[call];
	return { url, method: init?.method, body: JSON.parse(String(init?.body)) };
}

function show(view = shoppingView()) {
	render(OverlayHost);
	return render(Page, { data: pageData(view), params: {}, form: undefined });
}

async function cancel(user: ReturnType<typeof userEvent.setup>) {
	await user.click(await screen.findByRole('button', { name: 'Cancel' }));
	await waitFor(() => {
		expect(screen.queryByRole('alertdialog')).toBeNull();
	});
}

const atHome = () => screen.getByRole('region', { name: 'Already at home' });

const rowNames = (group: string) => {
	return within(screen.getByRole('region', { name: group }))
		.getAllByRole('checkbox')
		.map(
			(box) =>
				`${box.closest('li')?.querySelector('[data-slot="field-label"]')?.textContent?.trim()}${box.getAttribute('aria-checked') === 'true' ? '+' : ''}`
		);
};

describe('shopping list page', () => {
	it('groups items by aisle with checked ones last, and lists recipes and menus', () => {
		show();
		expect(screen.getByRole('heading', { level: 1, name: 'Shopping list' })).toBeTruthy();
		expect(screen.getByText('2 of 3 left to buy')).toBeTruthy();
		expect(rowNames('Produce')).toEqual(['Potatoes', 'Carrots+']);
		expect(rowNames('Dairy')).toEqual(['Milk']);
		expect(screen.getByText('2 kg · For Beef stew · In pantry: 500 g')).toBeTruthy();

		const listed = within(screen.getByRole('region', { name: 'On this list' }));
		expect(listed.getByRole('link', { name: 'Beef stew' }).getAttribute('href')).toBe('/recipes/Mains/Stew');
		expect(listed.getByText('Week menu')).toBeTruthy();
		expect(listed.queryByText('milk')).toBeNull();
		expect(listed.getByRole<HTMLInputElement>('textbox', { name: 'Servings for Beef stew' }).value).toBe('6');
		expect(listed.getByRole('button', { name: 'Remove Beef stew' })).toBeTruthy();
		expect(listed.getByRole('button', { name: 'Remove 2026-W49' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Remove checked' }).hasAttribute('disabled')).toBe(false);
		expect(Object.hasOwn(screen.getByRole('button', { name: 'Clear list' }).dataset, 'agentConfirm')).toBe(false);
		expect(screen.queryByRole('region', { name: 'Problems with this list' })).toBeNull();
	});

	it('checks an item off right away and saves it', async () => {
		const user = userEvent.setup();
		let respond: (response: Response) => void = () => {};
		const fetch = stubFetch(new Promise<Response>((resolve) => (respond = resolve)));
		show();
		await user.click(screen.getByRole('checkbox', { name: 'Potatoes' }));
		expect(rowNames('Produce')).toEqual(['Carrots+', 'Potatoes+']);
		expect(screen.getByRole('button', { name: 'Remove checked' })).toBeTruthy();
		expect(sent(fetch)).toEqual({ url: '/api/shopping', method: 'POST', body: { action: 'check', names: ['Potatoes'], checked: true } });

		const saved = shoppingView();
		saved.groups[0].rows[1].checked = true;
		respond(Response.json(saved));
		await waitFor(() => {
			expect(kit.refreshSync).toHaveBeenCalled();
		});
		expect(kit.refresh).not.toHaveBeenCalled();
		expect(rowNames('Produce')).toEqual(['Carrots+', 'Potatoes+']);
		expect(screen.getByText('1 of 3 left to buy')).toBeTruthy();
	});

	it('takes a full refresh, not an old view, when two check-offs overlap', async () => {
		const user = userEvent.setup();
		let first: (response: Response) => void = () => {};
		let second: (response: Response) => void = () => {};
		stubFetch(new Promise<Response>((resolve) => (first = resolve)), new Promise<Response>((resolve) => (second = resolve)));
		show();
		await user.click(screen.getByRole('checkbox', { name: 'Potatoes' }));
		await user.click(screen.getByRole('checkbox', { name: 'Milk' }));

		second(Response.json(shoppingView({ warnings: ['Second view'] })));
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalledTimes(1);
		});
		first(Response.json(shoppingView({ warnings: ['First view'] })));
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalledTimes(2);
		});
		expect(kit.refreshSync).not.toHaveBeenCalled();
		expect(screen.queryByText('First view')).toBeNull();
		expect(screen.queryByText('Second view')).toBeNull();
	});

	it('takes a full refresh when the earlier of two overlapping check-offs finishes first', async () => {
		const user = userEvent.setup();
		let first: (response: Response) => void = () => {};
		let second: (response: Response) => void = () => {};
		stubFetch(new Promise<Response>((resolve) => (first = resolve)), new Promise<Response>((resolve) => (second = resolve)));
		show();
		await user.click(screen.getByRole('checkbox', { name: 'Potatoes' }));
		await user.click(screen.getByRole('checkbox', { name: 'Milk' }));

		first(Response.json(shoppingView({ warnings: ['First view'] })));
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalledTimes(1);
		});
		second(Response.json(shoppingView({ warnings: ['Second view'] })));
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalledTimes(2);
		});
		expect(kit.refreshSync).not.toHaveBeenCalled();
		expect(screen.queryByText('Second view')).toBeNull();
	});

	it('keeps the saved view when only the sync status refreshes, and takes a full refresh', async () => {
		const user = userEvent.setup();
		const saved = shoppingView();
		saved.groups[0].rows[1].checked = true;
		stubFetch(saved);
		const view = shoppingView();
		const page = show(view);
		await user.click(screen.getByRole('checkbox', { name: 'Potatoes' }));
		await waitFor(() => {
			expect(kit.refreshSync).toHaveBeenCalled();
		});
		const layoutOnly = { ...pageData(view), sync: { remote: true, lastSync: null, lastError: null, pendingChanges: 1, syncing: false } };
		await page.rerender({ data: layoutOnly });
		expect(screen.getByText('1 of 3 left to buy')).toBeTruthy();
		await page.rerender({ data: pageData(shoppingView()) });
		expect(screen.getByText('2 of 3 left to buy')).toBeTruthy();
	});

	it('unchecks an item, and puts it back when saving fails', async () => {
		const user = userEvent.setup();
		const fetch = stubFetch({ status: 500, message: 'The repository is busy' });
		show();
		await user.click(screen.getByRole('checkbox', { name: 'Carrots' }));
		expect(sent(fetch).body).toEqual({ action: 'check', names: ['carrots', 'carrot'], checked: false });
		expect(await screen.findByText('Couldn’t uncheck Carrots')).toBeTruthy();
		expect(screen.getByText('The repository is busy')).toBeTruthy();
		await waitFor(() => {
			expect(rowNames('Produce')).toEqual(['Potatoes', 'Carrots+']);
		});
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalledOnce();
		});
		expect(kit.refreshSync).not.toHaveBeenCalled();
	});

	it('hides checked items', async () => {
		const user = userEvent.setup();
		show();
		await user.click(screen.getByRole('switch', { name: 'Hide checked' }));
		expect(rowNames('Produce')).toEqual(['Potatoes']);
		await user.click(screen.getByRole('switch', { name: 'Hide checked' }));
		expect(rowNames('Produce')).toEqual(['Potatoes', 'Carrots+']);
	});

	it('says when every item is checked off and hidden', async () => {
		const user = userEvent.setup();
		const view = shoppingView();
		view.groups = [{ name: 'Produce', rows: [{ ...view.groups[0].rows[0] }] }];
		show(view);
		await user.click(screen.getByRole('switch', { name: 'Hide checked' }));
		expect(screen.getByText('Everything is checked off.')).toBeTruthy();
	});

	it('adds several typed items with Enter', async () => {
		const user = userEvent.setup();
		const fetch = stubFetch();
		show();
		const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Add items' });
		await user.type(field, '2 kg potatoes, 1,5 l milk{Enter}');
		expect(sent(fetch)).toEqual({
			url: '/api/shopping',
			method: 'POST',
			body: { action: 'add-items', items: ['2 kg potatoes', '1,5 l milk'] }
		});
		await waitFor(() => {
			expect(field.value).toBe('');
		});
		expect(kit.refreshSync).toHaveBeenCalled();
		expect(kit.refresh).not.toHaveBeenCalled();
	});

	it('ignores an empty add and keeps the text when adding fails', async () => {
		const user = userEvent.setup();
		const fetch = stubFetch({ status: 400, message: '"items" must be a list of text' });
		show();
		await user.click(screen.getByRole('button', { name: 'Add to list' }));
		expect(fetch).not.toHaveBeenCalled();
		const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Add items' });
		await user.type(field, 'eggs');
		await user.click(screen.getByRole('button', { name: 'Add to list' }));
		expect(await screen.findByText('Couldn’t add the items')).toBeTruthy();
		expect(screen.getByText('"items" must be a list of text')).toBeTruthy();
		expect(field.value).toBe('eggs');
		expect(kit.refresh).not.toHaveBeenCalled();
		expect(kit.refreshSync).not.toHaveBeenCalled();
	});

	it('changes the servings of a recipe', async () => {
		const user = userEvent.setup();
		const fetch = stubFetch();
		show();
		const servings = screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings for Beef stew' });
		await user.clear(servings);
		await user.type(servings, '8{Enter}');
		await waitFor(() => {
			expect(fetch).toHaveBeenCalled();
		});
		expect(sent(fetch).body).toEqual({ action: 'update', index: 0, quantity: '8%servings' });
		await waitFor(() => {
			expect(kit.refreshSync).toHaveBeenCalled();
		});
	});

	it('shows the recipe servings when the list gives none, and other amounts as text', async () => {
		const view = shoppingView();
		view.entries = [
			{ ...view.entries[0], quantity: null },
			{
				index: 1,
				kind: 'recipe',
				path: 'Bread',
				label: 'Bread',
				quantity: { value: { kind: 'number', value: 2 }, unit: 'loaves', scalable: true },
				found: true
			}
		];
		show(view);
		expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings for Beef stew' }).value).toBe('4');
		expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings for Bread' }).value).toBe('');
		expect(screen.getByText('2 loaves')).toBeTruthy();
	});

	it('removes a recipe from the list only after confirming', async () => {
		const user = userEvent.setup();
		const fetch = stubFetch();
		show();
		await user.click(screen.getByRole('button', { name: 'Remove Beef stew' }));
		await cancel(user);
		expect(fetch).not.toHaveBeenCalled();

		await user.click(screen.getByRole('button', { name: 'Remove Beef stew' }));
		expect(await screen.findByRole('alertdialog', { name: 'Remove Beef stew from the list?' })).toBeTruthy();
		const confirm = screen.getByRole('button', { name: 'Remove from list' });
		expect(confirm.getAttribute('data-agent-confirm')).toBe('Removes Beef stew and its ingredients from the shopping list');
		await user.click(confirm);
		await waitFor(() => {
			expect(fetch).toHaveBeenCalledTimes(1);
		});
		expect(sent(fetch).body).toEqual({ action: 'remove', index: 0 });
		await waitFor(() => {
			expect(kit.refreshSync).toHaveBeenCalled();
		});
	});

	it('removes an item typed by hand from its row menu only after confirming', async () => {
		const user = userEvent.setup();
		const fetch = stubFetch();
		show();
		await user.click(screen.getByRole('button', { name: 'Actions for Milk' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Remove from list' }));
		await cancel(user);
		expect(fetch).not.toHaveBeenCalled();

		await user.click(screen.getByRole('button', { name: 'Actions for Milk' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Remove from list' }));
		expect(await screen.findByRole('alertdialog', { name: 'Remove Milk from the list?' })).toBeTruthy();
		const confirm = screen.getByRole('button', { name: 'Remove item' });
		expect(confirm.getAttribute('data-agent-confirm')).toBe('Removes Milk from the shopping list');
		await user.click(confirm);
		await waitFor(() => {
			expect(fetch).toHaveBeenCalledTimes(1);
		});
		expect(sent(fetch).body).toEqual({ action: 'remove-items', names: ['milk'] });
		expect(await screen.findByText('Removed Milk from the list')).toBeTruthy();
		expect(kit.refreshSync).toHaveBeenCalled();
	});

	it('keeps quiet when removing an item fails', async () => {
		const user = userEvent.setup();
		stubFetch({ status: 404, message: 'That item is no longer on the list' });
		show();
		await user.click(screen.getByRole('button', { name: 'Actions for Milk' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Remove from list' }));
		await user.click(await screen.findByRole('button', { name: 'Remove item' }));
		expect(await screen.findByText('Couldn’t remove Milk from the list')).toBeTruthy();
		expect(screen.getByText('That item is no longer on the list')).toBeTruthy();
		expect(screen.queryByText('Removed Milk from the list')).toBeNull();
		expect(kit.refresh).not.toHaveBeenCalled();
		expect(kit.refreshSync).not.toHaveBeenCalled();
	});

	it('shows how a menu on the list is scaled', () => {
		const view = shoppingView();
		view.entries[1] = { ...view.entries[1], quantity: { value: { kind: 'number', value: 2 }, unit: null, scalable: true } };
		show(view);
		expect(screen.getByText('Week menu × 2')).toBeTruthy();
	});

	it('links a week menu to the planner and offers no amount control for it', () => {
		const view = shoppingView();
		view.entries.push({ index: 9, kind: 'menu', path: 'Party.menu', label: 'Party', quantity: null, found: true });
		show(view);
		const listed = within(screen.getByRole('region', { name: 'On this list' }));
		expect(listed.getByRole('link', { name: 'Open Week 49, 2026 in planner' }).getAttribute('href')).toBe('/plan/2026-W49');
		expect(listed.getAllByRole('link', { name: /in planner/ })).toHaveLength(1);
		expect(listed.getAllByRole('textbox', { name: /^Servings for/ })).toHaveLength(1);
	});

	it('moves an item to another aisle', async () => {
		const user = userEvent.setup();
		const fetch = vi.fn(async () => Response.json({ pantry: { items: [], error: null }, aisles: { categories: [], text: '' } }));
		vi.stubGlobal('fetch', fetch);
		show();
		await user.click(screen.getByRole('button', { name: 'Actions for Milk' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Move to aisle…' }));
		const dialog = await screen.findByRole('dialog', { name: 'Move Milk to an aisle' });
		const aisle = within(dialog).getByRole<HTMLInputElement>('combobox', { name: 'Aisle' });
		expect(aisle.value).toBe('Dairy');
		await user.clear(aisle);
		await user.type(aisle, 'Fridge');
		await user.click(within(dialog).getByRole('button', { name: 'Move item' }));
		await waitFor(() => {
			expect(fetch).toHaveBeenCalled();
		});
		const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('/api/pantry');
		expect(JSON.parse(String(init.body))).toEqual({ action: 'set-aisle', ingredient: 'Milk', aisle: 'Fridge' });
		expect(await screen.findByText('Moved Milk to Fridge')).toBeTruthy();
		expect(kit.refresh).toHaveBeenCalled();
		expect(kit.refreshSync).not.toHaveBeenCalled();
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).toBeNull();
		});
	});

	it('offers every aisle when moving an item from Other', async () => {
		const user = userEvent.setup();
		const view = shoppingView();
		view.groups.push({ name: 'Other', rows: [{ ...view.groups[1].rows[0], key: 'glue', name: 'Glue' }] });
		show(view);
		await user.click(screen.getByRole('button', { name: 'Actions for Glue' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Move to aisle…' }));
		const dialog = await screen.findByRole('dialog', { name: 'Move Glue to an aisle' });
		const aisle = within(dialog).getByRole<HTMLInputElement>('combobox', { name: 'Aisle' });
		expect(aisle.value).toBe('');
		await user.click(aisle);
		expect(
			within(dialog)
				.getAllByRole('option')
				.map((option) => option.textContent?.trim())
		).toEqual(['Produce', 'Dairy', 'Bakery']);
	});

	it('removes checked items only after confirming', async () => {
		const user = userEvent.setup();
		const fetch = stubFetch();
		show();
		await user.click(screen.getByRole('button', { name: 'Remove checked' }));
		await cancel(user);
		expect(fetch).not.toHaveBeenCalled();

		await user.click(screen.getByRole('button', { name: 'Remove checked' }));
		const dialog = await screen.findByRole('alertdialog', { name: 'Remove the checked items?' });
		expect(within(dialog).getByText('This removes 1 checked item from the list.')).toBeTruthy();
		const confirm = screen.getByRole('button', { name: 'Remove checked items' });
		expect(confirm.getAttribute('data-agent-confirm')).toBe('Removes every checked item from the shopping list');
		await user.click(confirm);
		await waitFor(() => {
			expect(fetch).toHaveBeenCalledTimes(1);
		});
		expect(sent(fetch).body).toEqual({ action: 'remove-checked' });
		await waitFor(() => {
			expect(kit.refreshSync).toHaveBeenCalled();
		});
	});

	it('turns off Remove checked while nothing is checked', () => {
		const view = shoppingView();
		view.groups[0].rows[0].checked = false;
		show(view);
		expect(screen.getByRole('button', { name: 'Remove checked' }).hasAttribute('disabled')).toBe(true);
	});

	it('clears the list only after confirming', async () => {
		const user = userEvent.setup();
		const fetch = stubFetch(shoppingView({ entries: [], groups: [] }));
		show();
		await user.click(screen.getByRole('button', { name: 'Clear list' }));
		await user.click(await screen.findByRole('button', { name: 'Cancel' }));
		await waitFor(() => {
			expect(screen.queryByRole('alertdialog')).toBeNull();
		});
		expect(fetch).not.toHaveBeenCalled();

		await user.click(screen.getByRole('button', { name: 'Clear list' }));
		expect(await screen.findByRole('alertdialog', { name: 'Clear the shopping list?' })).toBeTruthy();
		const confirm = screen.getByRole('button', { name: 'Clear everything' });
		expect(confirm.getAttribute('data-agent-confirm')).toBe('Removes every recipe and item from the shopping list');
		await user.click(confirm);
		await waitFor(() => {
			expect(fetch).toHaveBeenCalled();
		});
		expect(sent(fetch).body).toEqual({ action: 'clear' });
		expect(await screen.findByRole('heading', { name: 'Your shopping list is empty' })).toBeTruthy();
		expect(kit.refreshSync).toHaveBeenCalled();
	});

	it('says why clearing the list failed and keeps the list', async () => {
		const user = userEvent.setup();
		stubFetch({ status: 503, message: 'The recipe repository is not ready' });
		show();
		await user.click(screen.getByRole('button', { name: 'Clear list' }));
		await user.click(await screen.findByRole('button', { name: 'Clear everything' }));
		expect(await screen.findByText('Couldn’t clear the list')).toBeTruthy();
		expect(screen.getByText('The recipe repository is not ready')).toBeTruthy();
		expect(rowNames('Produce')).toEqual(['Potatoes', 'Carrots+']);
		expect(kit.refresh).not.toHaveBeenCalled();
		expect(kit.refreshSync).not.toHaveBeenCalled();
	});

	it('shows an empty state that leads to recipes and the planner', () => {
		show(shoppingView({ entries: [], groups: [] }));
		expect(screen.getByRole('heading', { level: 2, name: 'Your shopping list is empty' })).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Browse recipes' }).getAttribute('href')).toBe('/');
		expect(screen.getByRole('link', { name: 'Open the planner' }).getAttribute('href')).toBe('/plan');
		expect(screen.queryByRole('button', { name: 'Clear list' })).toBeNull();
		expect(screen.queryByText(/left to buy/)).toBeNull();
		expect(screen.getByRole('textbox', { name: 'Add items' })).toBeTruthy();
	});

	it('lists missing recipes and warnings', () => {
		const view = shoppingView({ missing: ['Old/Gone'], warnings: ['No yield in loaf to scale Bread by'] });
		view.entries[0] = { ...view.entries[0], found: false };
		show(view);
		const notice = screen.getByRole('region', { name: 'Problems with this list' });
		expect(within(notice).getByText('Can’t find the recipe Old/Gone. Remove it from the list, or restore the recipe.')).toBeTruthy();
		expect(within(notice).getByText('No yield in loaf to scale Bread by')).toBeTruthy();
		expect(screen.getByText('Not found')).toBeTruthy();
		expect(screen.queryByRole('link', { name: 'Beef stew' })).toBeNull();
		expect(screen.queryByRole('textbox', { name: 'Servings for Beef stew' })).toBeNull();
	});

	it('refreshes when the window gets focus, but not while a check-off is saving', async () => {
		const user = userEvent.setup();
		let respond: (response: Response) => void = () => {};
		stubFetch(new Promise<Response>((resolve) => (respond = resolve)));
		show();
		globalThis.dispatchEvent(new Event('focus'));
		expect(kit.refresh).toHaveBeenCalledTimes(1);
		await waitFor(() => {
			expect(kit.refresh.mock.results[0]).toBeTruthy();
		});
		await Promise.resolve();
		kit.refresh.mockClear();

		await user.click(screen.getByRole('checkbox', { name: 'Potatoes' }));
		globalThis.dispatchEvent(new Event('focus'));
		expect(kit.refresh).not.toHaveBeenCalled();
		respond(Response.json(shoppingView()));
		await waitFor(() => {
			expect(kit.refreshSync).toHaveBeenCalledTimes(1);
		});
		expect(kit.refresh).not.toHaveBeenCalled();
	});

	describe('Already at home', () => {
		it('shows the shopping items that the pantry covers in a closed group after the aisles', async () => {
			const user = userEvent.setup();
			show(atHomeView());
			const regions = within(screen.getByRole('region', { name: 'Produce' }).parentElement!).getAllByRole('region');
			expect(regions.map((region) => region.getAttribute('aria-label') ?? region.querySelector('h2')?.textContent)).toEqual([
				'Produce',
				'Dairy',
				'Already at home'
			]);
			const toggle = within(atHome()).getByRole('button', { name: 'Already at home' });
			expect(toggle.getAttribute('aria-expanded')).toBe('false');
			expect(within(atHome()).getByText('2 items')).toBeTruthy();
			expect(within(atHome()).queryByRole('checkbox')).toBeNull();
			expect(screen.getByText('2 of 3 left to buy')).toBeTruthy();

			await user.click(toggle);
			expect(toggle.getAttribute('aria-expanded')).toBe('true');
			expect(rowNames('Already at home')).toEqual(['Rice', 'Salt']);
			expect(within(atHome()).getByText('For Risotto · In pantry: 1 kg')).toBeTruthy();
			expect(within(atHome()).getByText('For Beef stew, Risotto · In pantry: in stock')).toBeTruthy();
		});

		it('checks off a shopping item that is already at home, and lets Remove checked remove it', async () => {
			const user = userEvent.setup();
			const view = atHomeView();
			view.groups[0].rows[0].checked = false;
			const fetch = stubFetch(new Promise<Response>(() => {}));
			show(view);
			expect(screen.getByRole('button', { name: 'Remove checked' }).hasAttribute('disabled')).toBe(true);
			await user.click(within(atHome()).getByRole('button', { name: 'Already at home' }));
			await user.click(screen.getByRole('checkbox', { name: 'Salt' }));
			expect(rowNames('Already at home')).toEqual(['Rice', 'Salt+']);
			expect(sent(fetch).body).toEqual({ action: 'check', names: ['Salt'], checked: true });
			expect(screen.getByRole('button', { name: 'Remove checked' }).hasAttribute('disabled')).toBe(false);
			expect(screen.getByText('3 of 3 left to buy')).toBeTruthy();

			await user.click(screen.getByRole('switch', { name: 'Hide checked' }));
			expect(rowNames('Already at home')).toEqual(['Rice']);
			await user.click(screen.getByRole('button', { name: 'Remove checked' }));
			const dialog = await screen.findByRole('alertdialog', { name: 'Remove the checked items?' });
			expect(within(dialog).getByText('This removes 1 checked item from the list.')).toBeTruthy();
		});

		it('says when the pantry covers the whole list', () => {
			show({ ...atHomeView(), groups: [] });
			expect(screen.getByText('The pantry covers the whole list.')).toBeTruthy();
			expect(screen.queryByText('Nothing to buy yet.')).toBeNull();
			expect(within(atHome()).getByText('2 items')).toBeTruthy();
		});

		it('leaves out the group when the pantry covers nothing', () => {
			show();
			expect(screen.queryByRole('region', { name: 'Already at home' })).toBeNull();
		});

		it('leaves out the group when every shopping item in it is checked and hidden', async () => {
			const user = userEvent.setup();
			const view = atHomeView();
			view.atHome = view.atHome.map((r) => ({ ...r, checked: true }));
			show(view);
			expect(screen.getByRole('region', { name: 'Already at home' })).toBeTruthy();
			await user.click(screen.getByRole('switch', { name: 'Hide checked' }));
			expect(screen.queryByRole('region', { name: 'Already at home' })).toBeNull();
		});
	});
});

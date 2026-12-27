import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShoppingView } from '#lib/cooklang/shopping-view.ts';
import Page from './+page.svelte';
import { atHomeView, pageData, partlyLooseView, shoppingView } from './fixtures';
import { shoppingUse } from '../../test/fixtures/shopping-item';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}), refreshSync: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	toast.dismiss();
});

type Reply = ShoppingView | Promise<Response> | { status: number; message: string };

function stubFetch(...replies: Reply[]) {
	let served = 0;
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) => {
		const reply = replies.at(served) ?? shoppingView();
		served += 1;
		if (reply instanceof Promise) return reply;
		if ('status' in reply) return Response.json({ message: reply.message }, { status: reply.status });
		return Response.json(reply);
	});
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

function sent(fetch: ReturnType<typeof stubFetch>) {
	const [url, init] = fetch.mock.calls.at(0)!;
	return { url, method: init?.method, body: JSON.parse(typeof init?.body === 'string' ? init.body : '') as unknown };
}

function changedStew(servings: number) {
	const view = shoppingView();
	const ref = `stew-${String(servings)}`;
	view.entries[0] = {
		...view.entries.at(0)!,
		ref,
		quantity: { value: { kind: 'number', value: servings }, unit: 'servings', scalable: true },
		amount: { countOf: 'servings', count: servings, text: `${String(servings)} servings` }
	};
	return { ...view, updatedRef: ref };
}

const stewServings = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings for Beef stew' });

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

const itemNames = (group: string) => {
	return within(screen.getByRole('region', { name: group }))
		.getAllByRole('checkbox')
		.map(
			(box) =>
				`${box.closest('li')?.querySelector('[data-slot="field-label"]')?.textContent.trim() ?? ''}${box.getAttribute('aria-checked') === 'true' ? '+' : ''}`
		);
};

async function moveMilk(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole('button', { name: 'Actions for Milk' }));
	await user.click(await screen.findByRole('menuitem', { name: 'Move to aisle…' }));
	const dialog = await screen.findByRole('dialog', { name: 'Move Milk to an aisle' });
	const aisle = within(dialog).getByRole<HTMLInputElement>('combobox', { name: 'Aisle' });
	expect(aisle.value).toBe('Dairy');
	await user.clear(aisle);
	await user.type(aisle, 'Fridge');
	await user.click(within(dialog).getByRole('button', { name: 'Move item' }));
	return dialog;
}

describe('shopping list page', () => {
	it('checks an item off right away, sends a quick second change after the first, and keeps the saved view until a full refresh', async () => {
		const user = userEvent.setup();
		const first = Promise.withResolvers<Response>();
		const second = Promise.withResolvers<Response>();
		const fetch = stubFetch(first.promise, second.promise);
		const initial = shoppingView();
		const page = show(initial);
		await user.click(screen.getByRole('checkbox', { name: 'Potatoes' }));
		expect(itemNames('Produce')).toEqual(['Carrots+', 'Potatoes+']);
		expect(sent(fetch)).toEqual({ url: '/api/shopping', method: 'POST', body: { action: 'check', key: 'potatoes', checked: true } });
		await user.click(screen.getByRole('checkbox', { name: 'Potatoes' }));
		expect(itemNames('Produce')).toEqual(['Potatoes', 'Carrots+']);
		expect(fetch).toHaveBeenCalledTimes(1);

		const afterFirst = shoppingView({ warnings: ['First view'] });
		afterFirst.aisles.at(0)!.items.at(1)!.checked = true;
		first.resolve(Response.json(afterFirst));
		await waitFor(() => {
			expect(fetch).toHaveBeenCalledTimes(2);
		});
		expect(JSON.parse(fetch.mock.calls.at(1)![1]?.body as string)).toEqual({ action: 'check', key: 'potatoes', checked: false });
		expect(itemNames('Produce')).toEqual(['Potatoes', 'Carrots+']);

		second.resolve(Response.json(shoppingView({ warnings: ['Second view'] })));
		expect(await screen.findByText('Second view')).toBeTruthy();
		expect(screen.queryByText('First view')).toBeNull();
		expect(itemNames('Produce')).toEqual(['Potatoes', 'Carrots+']);
		expect(kit.refreshSync).toHaveBeenCalled();
		expect(kit.refresh).not.toHaveBeenCalled();

		const layoutOnly = { ...pageData(initial), sync: { remote: true, lastSync: null, lastError: null, pendingChanges: 1, syncing: false } };
		await page.rerender({ data: layoutOnly });
		expect(screen.getByText('Second view')).toBeTruthy();
		await page.rerender({ data: pageData(shoppingView()) });
		expect(screen.queryByText('Second view')).toBeNull();
	});

	it('compares the date of a label with the date of the browser, also when the server is a day behind', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 0, 30) });
		const uses = ['2026-12-22', '2026-12-23'].map((date) => shoppingUse(date, { sources: ['Beef stew'] }));
		const view = atHomeView();
		view.aisles.at(0)!.items.at(0)!.uses = uses.slice(0, 1);
		view.aisles.at(0)!.items.at(1)!.uses = uses;
		view.atHome.at(0)!.uses = uses;
		show(view);
		await userEvent.setup().click(screen.getByRole('button', { name: 'Already at home' }));
		const labels = screen.getAllByText(/^\w{3} \d+ \w{3}$/v).map((label) => {
			const name = label.closest('li')?.querySelector('label')?.textContent;
			return `${name ?? 'line'}: ${label.textContent}${label.closest('[data-gray]') ? ', gray' : ''}`;
		});
		const lines = ['line: Tue 22 Dec, gray', 'line: Wed 23 Dec'];
		expect(labels).toEqual(['Potatoes: Wed 23 Dec', ...lines, 'Rice: Wed 23 Dec', ...lines]);
	});

	it('unchecks an item, and puts it back when saving fails', async () => {
		const user = userEvent.setup();
		const fetch = stubFetch({ status: 500, message: 'The repository is busy' });
		show();
		await user.click(screen.getByRole('checkbox', { name: 'Carrots' }));
		expect(sent(fetch).body).toEqual({ action: 'check', key: 'carrots', checked: false });
		expect(await screen.findByText('Couldn’t uncheck Carrots')).toBeTruthy();
		expect(screen.getByText('The repository is busy')).toBeTruthy();
		await waitFor(() => {
			expect(itemNames('Produce')).toEqual(['Potatoes', 'Carrots+']);
		});
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalledOnce();
		});
		expect(kit.refreshSync).not.toHaveBeenCalled();
	});

	it('says when every item is checked off and hidden', async () => {
		const user = userEvent.setup();
		const view = shoppingView();
		view.aisles = [{ name: 'Produce', items: [{ ...view.aisles.at(0)!.items.at(0)! }] }];
		show(view);
		await user.click(screen.getByRole('switch', { name: 'Hide checked' }));
		expect(screen.getByText('Everything is checked off.')).toBeTruthy();
	});

	it('ignores an empty add, keeps the text when adding fails, and adds several typed items with Enter', async () => {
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

		await user.type(field, ', 1,5 l milk{Enter}');
		await waitFor(() => {
			expect(field.value).toBe('');
		});
		expect(JSON.parse(fetch.mock.calls.at(1)![1]?.body as string)).toEqual({ action: 'add-items', items: ['eggs', '1,5 l milk'] });
		expect(kit.refreshSync).toHaveBeenCalled();
	});

	it('shows the servings of a recipe or how many times to make it, and sends only a real change', async () => {
		const view = shoppingView();
		const stew = view.entries.at(0)!;
		view.entries = [
			{ ...stew, amount: { countOf: 'servings', count: 8, text: '2 l' } },
			{ ...stew, ref: 'bread', label: 'Bread', amount: { countOf: 'servings', count: null, text: '2 loaves' } },
			{ ...stew, ref: 'jam', label: 'Jam', amount: { countOf: 'times', count: 2, text: '× 2' } }
		];
		const fetch = stubFetch(view, view, { status: 500, message: 'The disk is full' });
		show(view);
		const user = userEvent.setup();
		const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
		expect(stewServings().value).toBe('8');
		expect(field('Servings for Bread').value).toBe('');
		expect(field('Times to make Jam').value).toBe('2');
		expect(screen.getByRole('button', { name: 'More times' })).toBeTruthy();
		for (const text of ['2 l', '2 loaves', '× 2']) expect(screen.getByText(text)).toBeTruthy();

		await user.clear(stewServings());
		await user.tab();
		expect(fetch).not.toHaveBeenCalled();
		await user.type(field('Servings for Bread'), '3{Enter}');
		await waitFor(() => {
			expect(fetch).toHaveBeenCalledTimes(1);
		});
		expect(sent(fetch).body).toEqual({ action: 'update', ref: 'bread', quantity: '3%servings' });
		for (const keys of ['4{Enter}', '5{Enter}']) {
			await user.clear(field('Times to make Jam'));
			await user.type(field('Times to make Jam'), keys);
		}
		expect(await screen.findByText('Couldn’t change how many times to make Jam')).toBeTruthy();
		expect(JSON.parse(fetch.mock.calls.at(1)![1]?.body as string)).toEqual({ action: 'update', ref: 'jam', quantity: '4' });
	});

	it('groups items by aisle, lists recipes and menus, and removes a recipe only after confirming', async () => {
		const user = userEvent.setup();
		const fetch = stubFetch();
		const view = shoppingView();
		view.entries.push({
			ref: 'party',
			kind: 'menu',
			path: 'Party.menu',
			label: 'Party',
			quantity: null,
			amount: null,
			found: true,
			readable: true
		});
		show(view);
		expect(screen.getByRole('heading', { level: 1, name: 'Shopping list' })).toBeTruthy();
		expect(screen.getByText('2 of 3 left to buy')).toBeTruthy();
		expect(itemNames('Produce')).toEqual(['Potatoes', 'Carrots+']);
		expect(itemNames('Dairy')).toEqual(['Milk']);
		expect(screen.getByText('2 kg · For Beef stew · In pantry: 500 g')).toBeTruthy();
		expect(screen.queryByRole('region', { name: 'Already at home' })).toBeNull();
		expect(screen.queryByRole('region', { name: 'Problems with this list' })).toBeNull();
		const listed = within(screen.getByRole('region', { name: 'On this list' }));
		expect(listed.getByRole('link', { name: 'Beef stew' }).getAttribute('href')).toBe('/recipes/Mains/Stew');
		expect(listed.queryByText('milk')).toBeNull();
		expect(listed.getByRole<HTMLInputElement>('textbox', { name: 'Servings for Beef stew' }).value).toBe('6');
		expect(listed.getByRole('link', { name: 'Open Week 49, 2026 in planner' }).getAttribute('href')).toBe('/plan/2026-W49');
		expect(listed.getAllByRole('link', { name: /in planner/v })).toHaveLength(1);
		expect(listed.getAllByRole('textbox', { name: /^Servings for/v })).toHaveLength(1);

		await user.click(screen.getByRole('button', { name: 'Remove Beef stew' }));
		await cancel(user);
		expect(fetch).not.toHaveBeenCalled();

		await user.click(screen.getByRole('button', { name: 'Remove Beef stew' }));
		expect(await screen.findByRole('alertdialog', { name: 'Remove Beef stew from the list?' })).toBeTruthy();
		const confirm = screen.getByRole('button', { name: 'Remove from list' });
		expect(confirm.dataset['agentConfirm']).toBe('Removes Beef stew and its ingredients from the shopping list');
		await user.click(confirm);
		await waitFor(() => {
			expect(fetch).toHaveBeenCalledTimes(1);
		});
		expect(sent(fetch).body).toEqual({ action: 'remove', ref: 'stew' });
		await waitFor(() => {
			expect(kit.refreshSync).toHaveBeenCalled();
		});
	});

	it('says that a list entry is gone and loads the current list', async () => {
		const user = userEvent.setup();
		stubFetch({ status: 404, message: 'That item is no longer on the list' });
		show();
		await user.click(screen.getByRole('button', { name: 'Remove Beef stew' }));
		await user.click(await screen.findByRole('button', { name: 'Remove from list' }));
		expect(await screen.findByText('That item is no longer on the list')).toBeTruthy();
		expect(kit.refresh).toHaveBeenCalledTimes(1);
	});

	it('changes the servings two times in a row, and keeps the focus in the field', async () => {
		const user = userEvent.setup();
		const first = Promise.withResolvers<Response>();
		const fetch = stubFetch(first.promise, changedStew(9));
		show();
		await user.clear(stewServings());
		await user.type(stewServings(), '8{Enter}');
		await user.clear(stewServings());
		await user.type(stewServings(), '9{Enter}');
		first.resolve(Response.json(changedStew(8)));
		await waitFor(() => {
			expect(kit.refreshSync).toHaveBeenCalledTimes(2);
		});
		expect(fetch.mock.calls.map(([, init]) => JSON.parse(init?.body as string) as unknown)).toEqual([
			{ action: 'update', ref: 'stew', quantity: '8%servings' },
			{ action: 'update', ref: 'stew-8', quantity: '9%servings' }
		]);
		expect(stewServings().value).toBe('9');
		expect(document.activeElement).toBe(stewServings());
	});

	it('removes a loose item from its shopping item menu only after confirming', async () => {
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
		expect(confirm.dataset['agentConfirm']).toBe('Removes Milk from the shopping list');
		await user.click(confirm);
		await waitFor(() => {
			expect(fetch).toHaveBeenCalledTimes(1);
		});
		expect(sent(fetch).body).toEqual({ action: 'remove-loose-item', key: 'milk' });
		expect(await screen.findByText('Removed Milk from the list')).toBeTruthy();
		expect(kit.refreshSync).toHaveBeenCalled();
	});

	it('moves an item to another aisle through the shopping list, shows it there at once, and returns focus to the actions button of the item', async () => {
		const user = userEvent.setup();
		const moved = shoppingView();
		moved.aisles = [moved.aisles.at(0)!, { name: 'Fridge', items: moved.aisles.at(1)!.items }];
		const fetch = stubFetch(moved);
		show();
		const potatoes = screen.getByRole('button', { name: 'Actions for Potatoes' });
		await user.click(potatoes);
		await user.click(await screen.findByRole('menuitem', { name: 'Move to aisle…' }));
		await user.click(
			within(await screen.findByRole('dialog', { name: 'Move Potatoes to an aisle' })).getByRole('button', { name: 'Cancel' })
		);
		await waitFor(() => {
			expect(document.activeElement).toBe(potatoes);
		});

		await moveMilk(user);
		expect(await screen.findByText('Moved Milk to Fridge')).toBeTruthy();
		expect(sent(fetch)).toEqual({ url: '/api/shopping', method: 'POST', body: { action: 'move-to-aisle', key: 'milk', aisle: 'Fridge' } });
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(itemNames('Fridge')).toEqual(['Milk']);
		expect(screen.queryByRole('region', { name: 'Dairy' })).toBeNull();
		expect(kit.refresh).not.toHaveBeenCalled();
		expect(kit.refreshSync).toHaveBeenCalled();
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).toBeNull();
		});
		await waitFor(() => {
			expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Actions for Milk' }));
		});
	});

	it('counts the checked items added by hand in the Remove checked confirm', async () => {
		const user = userEvent.setup();
		stubFetch();
		const view = shoppingView();
		view.aisles.at(1)!.items.at(0)!.checked = true;
		const page = show(view);
		await user.click(screen.getByRole('button', { name: 'Remove checked' }));
		const dialog = await screen.findByRole('alertdialog', { name: 'Remove the checked items you added by hand?' });
		expect(within(dialog).getByText(/^This removes 1 checked item that you added by hand\./v)).toBeTruthy();
		await cancel(user);

		const two = partlyLooseView();
		two.aisles.at(0)!.items.at(1)!.checked = true;
		two.aisles.at(1)!.items.at(0)!.checked = true;
		await page.rerender({ data: pageData(two) });
		await user.click(screen.getByRole('button', { name: 'Remove checked' }));
		expect(
			await screen.findByText(
				'This removes 2 checked items that you added by hand. Checked ingredients of recipes and week menus stay on the list.'
			)
		).toBeTruthy();
	});

	it('clears the list only after confirming', async () => {
		const user = userEvent.setup();
		const fetch = stubFetch(shoppingView({ entries: [], aisles: [] }));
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
		expect(confirm.dataset['agentConfirm']).toBe('Removes every recipe and item from the shopping list');
		await user.click(confirm);
		await waitFor(() => {
			expect(fetch).toHaveBeenCalled();
		});
		expect(sent(fetch).body).toEqual({ action: 'clear' });
		expect(await screen.findByRole('heading', { level: 2, name: 'Your shopping list is empty' })).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Browse recipes' }).getAttribute('href')).toBe('/');
		expect(screen.getByRole('link', { name: 'Open the planner' }).getAttribute('href')).toBe('/plan');
		expect(screen.queryByRole('button', { name: 'Clear list' })).toBeNull();
		expect(screen.queryByText(/left to buy/v)).toBeNull();
		expect(kit.refreshSync).toHaveBeenCalled();
	});

	it('lists missing recipes and warnings', () => {
		const view = shoppingView({ missing: ['Old/Gone'], warnings: ['No yield in loaf to scale Bread by'] });
		view.entries[0] = { ...view.entries.at(0)!, amount: null, found: false };
		view.entries[1] = { ...view.entries.at(1)!, readable: false };
		show(view);
		const notice = screen.getByRole('region', { name: 'Problems with this list' });
		expect(within(notice).getByText('Can’t find the recipe Old/Gone. Remove it from the list, or restore the recipe.')).toBeTruthy();
		expect(within(notice).getByText('No yield in loaf to scale Bread by')).toBeTruthy();
		expect(notice.querySelector('svg')).toBeTruthy();
		expect(screen.getByText('Not found').querySelector('svg')).toBeTruthy();
		expect(screen.getByText('Can’t be read').closest('li')?.textContent).toContain('2026-W49');
		expect(screen.queryByRole('link', { name: 'Beef stew' })).toBeNull();
		expect(screen.queryByRole('textbox', { name: 'Servings for Beef stew' })).toBeNull();
	});

	it('refreshes when the window gets focus, warns when that fails, and waits while a check-off is saving', async () => {
		const user = userEvent.setup();
		const respond = Promise.withResolvers<Response>();
		stubFetch(respond.promise);
		const offline = new Error('Failed to fetch');
		kit.refresh.mockRejectedValueOnce(offline);
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		show();
		dispatchEvent(new Event('focus'));
		await waitFor(() => {
			expect(warn).toHaveBeenCalledWith('Could not refresh the shopping list', offline);
		});
		dispatchEvent(new Event('focus'));
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalledTimes(2);
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		kit.refresh.mockClear();

		await user.click(screen.getByRole('checkbox', { name: 'Potatoes' }));
		dispatchEvent(new Event('focus'));
		respond.resolve(Response.json(shoppingView()));
		await waitFor(() => {
			expect(kit.refreshSync).toHaveBeenCalledTimes(1);
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(kit.refresh).not.toHaveBeenCalled();
	});

	describe('Already at home', () => {
		it('shows the shopping items at home in a closed group, checks one off, and lets Remove checked remove it', async () => {
			const user = userEvent.setup();
			const view = atHomeView();
			view.aisles.at(0)!.items.at(0)!.checked = false;
			const fetch = stubFetch(new Promise<Response>(() => {}));
			show(view);
			expect(screen.getByRole('button', { name: 'Remove checked' }).hasAttribute('disabled')).toBe(true);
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
			await user.click(toggle);
			expect(within(atHome()).getByText('For Beef stew, Risotto · In pantry: in stock')).toBeTruthy();
			await user.click(screen.getByRole('checkbox', { name: 'Salt' }));
			expect(itemNames('Already at home')).toEqual(['Rice', 'Salt+']);
			expect(sent(fetch).body).toEqual({ action: 'check', key: 'salt', checked: true });
			expect(screen.getByRole('button', { name: 'Remove checked' }).hasAttribute('disabled')).toBe(false);
			expect(screen.getByText('3 of 3 left to buy')).toBeTruthy();

			await user.click(screen.getByRole('switch', { name: 'Hide checked' }));
			expect(itemNames('Already at home')).toEqual(['Rice']);
			await user.click(screen.getByRole('button', { name: 'Remove checked' }));
			const dialog = await screen.findByRole('alertdialog', { name: 'Remove the checked items you added by hand?' });
			expect(
				within(dialog).getByText('No checked item was added by hand. Checked ingredients of recipes and week menus stay on the list.')
			).toBeTruthy();
		});

		it('says when the whole list is already at home, or when nothing is to buy yet', async () => {
			const { atHome: items } = atHomeView();
			const inPantry = items.map((item) => ({ ...item, uses: [shoppingUse(null, { covered: true })] }));
			const page = show(shoppingView({ aisles: [], atHome: inPantry }));
			expect(screen.getByText('The pantry covers the whole list.')).toBeTruthy();
			// An amount of an order that arrived covers the first item.
			const arrived = inPantry.map((item, index) => (index === 0 ? { ...item, uses: [shoppingUse(null, { covered: false })] } : item));
			await page.rerender({ data: pageData(shoppingView({ aisles: [], atHome: arrived })) });
			expect(screen.getByText('Everything on the list is already at home.')).toBeTruthy();
			expect(screen.queryByText('Nothing to buy yet.')).toBeNull();
			expect(within(atHome()).getByText('2 items')).toBeTruthy();

			await page.rerender({ data: pageData(shoppingView({ aisles: [] })) });
			expect(screen.getByText('Nothing to buy yet.')).toBeTruthy();
			const loose = shoppingView();
			loose.entries = [loose.entries.at(2)!];
			await page.rerender({ data: pageData(loose) });
			expect(itemNames('Dairy')).toEqual(['Milk']);
			expect(screen.queryByRole('region', { name: 'On this list' })).toBeNull();
		});
	});
});

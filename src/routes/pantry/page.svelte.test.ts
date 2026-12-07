import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Page from './+page.svelte';
import { pantryData, pantryItems } from './fixtures';
import type { PageProps } from './$types';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

let fetch: ReturnType<typeof vi.fn>;
beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(2026, 11, 5, 12));
	fetch = vi.fn(async () => Response.json({}));
	vi.stubGlobal('fetch', fetch);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	toast.dismiss();
});

function show(data = pantryData()) {
	render(OverlayHost);
	return render(Page, { data, params: {}, form: undefined });
}

function posted(call = 0) {
	const [url, init] = fetch.mock.calls[call] as [string, { method: string; body: string }];
	return { url, method: init.method, body: JSON.parse(init.body) };
}

const rowText = (region: HTMLElement) => {
	return within(region)
		.getAllByRole('listitem')
		.map((li) => li.textContent?.replaceAll(/\s+/g, ' ').trim());
};

describe('pantry page', () => {
	it('groups items by section with quantities, dates and badges', () => {
		show();
		expect(screen.getByRole('heading', { level: 1, name: 'Pantry' })).toBeTruthy();
		const fridge = screen.getByRole('region', { name: 'fridge' });
		expect(rowText(fridge)).toEqual([
			'Milk 1 l Expired Expires 4 Dec 2026 · Bought 1 Dec 2026',
			'Butter 250 g Expires in 2 days Expires 7 Dec 2026'
		]);
		expect(rowText(screen.getByRole('region', { name: 'cupboard' }))).toEqual(['Rice 400 g Running low Low at 500 g']);
		expect(within(fridge).getByText('Expired').getAttribute('data-tone')).toBe('danger');
		expect(within(fridge).getByText('Expires in 2 days').getAttribute('data-tone')).toBe('warning');
		expect(screen.getByRole('button', { name: 'Actions for Milk' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Add item' }).hasAttribute('disabled')).toBe(false);
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('counts the days to expiry from the browser date, not the server date', async () => {
		vi.setSystemTime(new Date(2026, 11, 6, 0, 30));
		show();
		const fridge = screen.getByRole('region', { name: 'fridge' });
		await waitFor(() => {
			expect(within(fridge).getByText('Expires tomorrow')).toBeTruthy();
		});
		expect(within(fridge).queryByText('Expires in 2 days')).toBeNull();
	});

	it('filters by item or section', async () => {
		const user = userEvent.setup();
		show();
		const filter = screen.getByRole('searchbox', { name: 'Filter' });
		await user.type(filter, 'ric');
		expect(screen.queryByRole('region', { name: 'fridge' })).toBeNull();
		expect(rowText(screen.getByRole('region', { name: 'cupboard' }))).toHaveLength(1);
		await user.clear(filter);
		await user.type(filter, 'FRIDGE');
		expect(rowText(screen.getByRole('region', { name: 'fridge' }))).toHaveLength(2);
		await user.type(filter, 'x');
		expect(screen.getByRole('heading', { name: 'Nothing matches “FRIDGEx”' })).toBeTruthy();
	});

	it('adds an item', async () => {
		const user = userEvent.setup();
		show();
		await user.click(screen.getByRole('button', { name: 'Add item' }));
		const dialog = await screen.findByRole('dialog', { name: 'Add to the pantry' });
		await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Oats');
		await user.type(within(dialog).getByRole('combobox', { name: 'Section' }), 'shelf');
		await user.type(within(dialog).getByRole('textbox', { name: 'Quantity' }), '1 kg');
		await user.click(within(dialog).getByRole('button', { name: 'Save item' }));
		await screen.findByText('Added Oats to the pantry');
		expect(posted()).toEqual({
			url: '/api/pantry',
			method: 'POST',
			body: {
				action: 'save',
				item: { name: 'Oats', section: 'shelf', quantity: '1%kg', low: null, expire: null, bought: null },
				original: null
			}
		});
		expect(kit.refresh).toHaveBeenCalled();
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).toBeNull();
		});
	});

	it('edits an item from its menu, renaming it and moving it to another section', async () => {
		const user = userEvent.setup();
		show();
		await user.click(screen.getByRole('button', { name: 'Actions for Butter' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));
		const dialog = await screen.findByRole('dialog', { name: 'Edit Butter' });
		const name = within(dialog).getByRole<HTMLInputElement>('textbox', { name: 'Name' });
		expect(name.value).toBe('Butter');
		await user.clear(name);
		await user.type(name, 'Salted butter');
		const section = within(dialog).getByRole<HTMLInputElement>('combobox', { name: 'Section' });
		await user.clear(section);
		await user.click(section);
		await user.click(await screen.findByRole('option', { name: 'cupboard' }));
		await user.click(within(dialog).getByRole('button', { name: 'Save item' }));
		await screen.findByText('Saved Salted butter');
		expect(posted().body).toEqual({
			action: 'save',
			item: { name: 'Salted butter', section: 'cupboard', quantity: '250%g', low: null, expire: '07.12.2026', bought: null },
			original: { name: 'Butter', section: 'fridge' }
		});
		expect(kit.refresh).toHaveBeenCalled();
	});

	it('shows a duplicate name in the form', async () => {
		const user = userEvent.setup();
		fetch.mockImplementation(async () => Response.json({ message: 'Milk is already in fridge' }, { status: 409 }));
		show();
		await user.click(screen.getByRole('button', { name: 'Actions for Butter' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));
		const dialog = await screen.findByRole('dialog', { name: 'Edit Butter' });
		const name = within(dialog).getByRole('textbox', { name: 'Name' });
		await user.clear(name);
		await user.type(name, 'Milk');
		await user.click(within(dialog).getByRole('button', { name: 'Save item' }));
		expect(await within(dialog).findByText('Milk is already in fridge')).toBeTruthy();
		expect(screen.getByRole('dialog', { name: 'Edit Butter' })).toBeTruthy();
		expect(kit.refresh).not.toHaveBeenCalled();
	});

	it('deletes an item after confirming', async () => {
		const user = userEvent.setup();
		show();
		await user.click(screen.getByRole('button', { name: 'Actions for Rice' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
		const confirm = await screen.findByRole('alertdialog', { name: 'Remove Rice from the pantry?' });
		const remove = within(confirm).getByRole('button', { name: 'Remove from pantry' });
		expect(remove.getAttribute('data-agent-confirm')).toBe('Removes Rice (cupboard) from the pantry');
		await user.click(remove);
		await screen.findByText('Removed Rice from the pantry');
		expect(posted()).toEqual({ url: '/api/pantry', method: 'POST', body: { action: 'delete', name: 'Rice', section: 'cupboard' } });
		expect(kit.refresh).toHaveBeenCalled();
	});

	it('keeps the item when the delete is cancelled', async () => {
		const user = userEvent.setup();
		show();
		await user.click(screen.getByRole('button', { name: 'Actions for Rice' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
		await user.click(await screen.findByRole('button', { name: 'Keep it' }));
		await waitFor(() => {
			expect(screen.queryByRole('alertdialog')).toBeNull();
		});
		expect(fetch).not.toHaveBeenCalled();
	});

	it('reports a failed delete', async () => {
		const user = userEvent.setup();
		fetch.mockImplementation(async () => Response.json({ message: 'Rice is not in the pantry' }, { status: 404 }));
		show();
		await user.click(screen.getByRole('button', { name: 'Actions for Rice' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
		await user.click(await screen.findByRole('button', { name: 'Remove from pantry' }));
		expect(await screen.findByText('Couldn’t remove Rice')).toBeTruthy();
		expect(screen.getByText('Rice is not in the pantry')).toBeTruthy();
		expect(kit.refresh).not.toHaveBeenCalled();
	});

	it('names repeated items by their section', () => {
		show(pantryData([...pantryItems, { ...pantryItems[0], section: 'freezer' }]));
		expect(screen.getByRole('button', { name: 'Actions for Milk in fridge' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Actions for Milk in freezer' })).toBeTruthy();
	});

	it('invites the first item into an empty pantry', async () => {
		const user = userEvent.setup();
		show(pantryData([]));
		expect(screen.getByRole('heading', { name: 'Your pantry is empty' })).toBeTruthy();
		expect(screen.queryByRole('searchbox')).toBeNull();
		await user.click(screen.getByRole('button', { name: 'Add your first item' }));
		expect(await screen.findByRole('dialog', { name: 'Add to the pantry' })).toBeTruthy();
	});

	it('shows an unreadable pantry file and turns editing off', () => {
		show(pantryData([], 'config/pantry.conf is not valid TOML: Invalid table header'));
		const alert = screen.getByRole('heading', { name: 'The pantry file can’t be read' }).closest('[role="alert"]')!;
		expect(alert).toBeTruthy();
		expect(alert.textContent).toContain('config/pantry.conf is not valid TOML: Invalid table header');
		expect(screen.getByRole('button', { name: 'Add item' }).hasAttribute('disabled')).toBe(true);
		expect(screen.queryByRole('button', { name: 'Add your first item' })).toBeNull();
		expect(screen.queryByRole('listitem')).toBeNull();
	});
});

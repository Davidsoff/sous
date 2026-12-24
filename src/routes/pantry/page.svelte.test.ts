import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import Page from './+page.svelte';
import { pantryData, pantryItems } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

let fetch: Mock<(url: string, init?: RequestInit) => Promise<Response>>;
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

function posted() {
	const [url, init] = fetch.mock.calls.at(0)!;
	const body = typeof init?.body === 'string' ? init.body : '';
	return { url, method: init?.method, body: JSON.parse(body) as unknown };
}

function item(name: string, section: string, expire: string | null) {
	return { name, section, quantity: null, low: null, expire, bought: null };
}

const rowText = (region: HTMLElement) => {
	return within(region)
		.getAllByRole('listitem')
		.map((li) => li.textContent.replaceAll(/\s+/gv, ' ').trim());
};

describe('pantry page', () => {
	it('groups items by section with warnings and day labels from the browser date, and filters by item or section', async () => {
		vi.setSystemTime(new Date(2026, 11, 6, 0, 30));
		const user = userEvent.setup();
		show(
			pantryData([
				...pantryItems,
				item('Ham', 'fridge', '2026-12-06'),
				item('Eggs', 'fridge', '2026-12-12'),
				item('Feta', 'fridge', '2026-12-13'),
				item('Salt', 'cupboard', null)
			])
		);
		expect(screen.getByRole('heading', { level: 1, name: 'Pantry' })).toBeTruthy();
		const fridge = screen.getByRole('region', { name: 'fridge' });
		await waitFor(() => {
			expect(rowText(fridge)).toEqual([
				'Milk 1 l Expired Expires 4 Dec 2026 · Bought 1 Dec 2026',
				'Butter 250 g Expires tomorrow Expires 7 Dec 2026 Use by Monday 7 December Mon',
				'Ham Expires today Expires 6 Dec 2026 Use by Sunday 6 December Sun',
				'Eggs Expires 12 Dec 2026 Use by Saturday 12 December Sat',
				'Feta Expires 13 Dec 2026'
			]);
		});
		expect(rowText(screen.getByRole('region', { name: 'cupboard' }))).toEqual(['Rice 400 g Running low Low at 500 g', 'Salt']);
		expect(within(fridge).getByText('Expired').dataset['tone']).toBe('error');
		expect(within(fridge).getByText('Expires tomorrow').dataset['tone']).toBe('warning');
		expect(within(fridge).getByText('Expires tomorrow').querySelector('svg')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Add item' }).hasAttribute('disabled')).toBe(false);
		expect(screen.queryByRole('alert')).toBeNull();

		const filter = screen.getByRole('searchbox', { name: 'Filter' });
		await user.type(filter, 'ric');
		expect(screen.queryByRole('region', { name: 'fridge' })).toBeNull();
		expect(rowText(screen.getByRole('region', { name: 'cupboard' }))).toEqual(['Rice 400 g Running low Low at 500 g']);
		await user.clear(filter);
		await user.type(filter, 'FRIDGE');
		expect(rowText(screen.getByRole('region', { name: 'fridge' }))).toHaveLength(5);
		await user.type(filter, 'x');
		expect(screen.getByRole('heading', { name: 'Nothing matches “FRIDGEx”' })).toBeTruthy();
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

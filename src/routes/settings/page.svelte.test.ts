import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Page from './+page.svelte';
import { householdView, pageData, pantryView } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

beforeEach(() => {
	localStorage.clear();
	kit.refresh.mockReset();
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	toast.dismiss();
});

function show(data = pageData()) {
	render(OverlayHost);
	return render(Page, { data, params: {}, form: undefined });
}

function refreshTo(view: ReturnType<typeof show>, overrides: Parameters<typeof pageData>[0]) {
	kit.refresh.mockImplementation(() => view.rerender({ data: pageData(overrides) }));
}

function body(fetch: ReturnType<typeof vi.fn>, call = 0): unknown {
	const [, init] = fetch.mock.calls[call] as [string, RequestInit];
	return JSON.parse(typeof init.body === 'string' ? init.body : '');
}

describe('aisles', () => {
	it('lists problems in the saved text after the refresh', async () => {
		const saved = pantryView('salt\n[Produce]\ntomato\n[produce]\n', 2);
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json(saved))
		);
		refreshTo(show(), { aisles: saved.aisles });
		await userEvent.setup().click(screen.getByRole('button', { name: 'Save aisles' }));
		const notice = await screen.findByRole('status', { name: 'Some lines in the saved aisle list don’t work as intended' });
		const items = within(notice)
			.getAllByRole('listitem')
			.map((li) => li.textContent);
		expect(items).toEqual(['Line 1: "salt" is not under an aisle, so it is ignored.', 'Line 4: [produce] is already on line 2.']);
	});
});

it('says why the aisle list is empty when Sous cannot read it', () => {
	show(pageData({ aisles: { text: '', categories: [], error: 'config/aisle.conf cannot be read: EACCES' } }));
	expect(screen.getByRole('status', { name: 'Problem in the aisle list' }).textContent).toContain(
		'config/aisle.conf cannot be read: EACCES'
	);
});

function pantrySwitch() {
	return screen.getByRole('switch', { name: 'Pantry subtraction' });
}

describe('household', () => {
	it('turns pantry subtraction on, then off, and refreshes', async () => {
		const fetch = vi.fn(async () => Response.json(householdView('subtract')));
		vi.stubGlobal('fetch', fetch);
		const view = show();
		const sync = screen.getByRole('region', { name: 'Sync' });
		expect(sync.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-05T08:00:00.000Z');
		expect(within(sync).getByText('2 files waiting to be pushed')).toBeTruthy();
		expect(within(sync).getByText('None')).toBeTruthy();
		refreshTo(view, householdView('subtract'));
		const user = userEvent.setup();
		await user.click(pantrySwitch());

		await screen.findByText('Pantry subtraction is on');
		expect(fetch).toHaveBeenCalledWith('/api/settings', expect.objectContaining({ method: 'POST' }));
		expect(body(fetch)).toEqual({ action: 'set-pantry-subtraction', mode: 'subtract' });
		expect(kit.refresh).toHaveBeenCalledTimes(1);
		expect(pantrySwitch().getAttribute('aria-checked')).toBe('true');

		fetch.mockImplementation(async () => Response.json(householdView('show')));
		refreshTo(view, householdView('show'));
		await user.click(pantrySwitch());
		await screen.findByText('Pantry subtraction is off');
		expect(body(fetch, 1)).toEqual({ action: 'set-pantry-subtraction', mode: 'show' });
		expect(pantrySwitch().getAttribute('aria-checked')).toBe('false');
	});

	it('says why the change failed and turns the switch back', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json({ message: 'config/sous.toml is not valid TOML' }, { status: 409 }))
		);
		show();
		await userEvent.setup().click(pantrySwitch());
		await screen.findByText('Couldn’t change pantry subtraction');
		expect(screen.getByText('config/sous.toml is not valid TOML')).toBeTruthy();
		await waitFor(() => {
			expect(pantrySwitch().getAttribute('aria-checked')).toBe('false');
		});
		expect(kit.refresh).not.toHaveBeenCalled();
	});

	it('shows the problem in the settings file', () => {
		const error = 'config/sous.toml has a wrong value: pantry_subtraction is "hide"';
		show(pageData({ household: { settings: { pantrySubtraction: 'show', supermarkets: [], preferOrganic: false }, error } }));
		expect(screen.getByRole('status', { name: 'Problem in the household settings' }).querySelector('svg')).toBeTruthy();
		expect(screen.getByText(error)).toBeTruthy();
	});
});

describe('sync', () => {
	it('reports a sync that ran but failed, and keeps an unsaved aisle edit on the refresh', async () => {
		const status = { remote: true, lastSync: null, lastError: 'Push rejected', pendingChanges: 1, syncing: true };
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json(status))
		);
		refreshTo(show(), { sync: status });
		const user = userEvent.setup();
		const field = screen.getByLabelText<HTMLTextAreaElement>('Aisle list');
		await user.type(field, 'basil');
		await user.click(screen.getByRole('button', { name: 'Sync now' }));
		await screen.findByText('Sync failed');
		const section = within(screen.getByRole('region', { name: 'Sync' }));
		await waitFor(() => {
			expect(section.getByText('Push rejected').classList.contains('error')).toBe(true);
		});
		expect(section.getByText('Not yet')).toBeTruthy();
		expect(section.getByText('1 file waiting to be pushed')).toBeTruthy();
		expect(section.getByRole<HTMLButtonElement>('button', { name: 'Sync now' }).disabled).toBe(true);
		expect(field.value).toBe('[Produce]\ntomato\nbasil');
		expect(kit.refresh).toHaveBeenCalled();
	});

	it('shows the aisles, the household setting, the defaults and the about details, and offers no sync without a remote', async () => {
		show(
			pageData({
				sync: { remote: false, lastSync: null, lastError: null, pendingChanges: 3, syncing: false },
				aiModel: 'anthropic:claude-sonnet'
			})
		);
		expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy();
		expect(screen.getByLabelText<HTMLTextAreaElement>('Aisle list').value).toBe('[Produce]\ntomato\n');
		expect(screen.getByText(/one ingredient per line/v)).toBeTruthy();
		expect(screen.queryByRole('status', { name: 'Some lines in the saved aisle list don’t work as intended' })).toBeNull();
		expect(within(screen.getByRole('region', { name: 'For the whole household' })).getByText(/every device/v)).toBeTruthy();
		expect(pantrySwitch().getAttribute('aria-checked')).toBe('false');
		await waitFor(() => {
			expect(screen.getByRole('radio', { name: 'Original' }).getAttribute('aria-checked')).toBe('true');
		});
		const about = within(screen.getByRole('region', { name: 'About' }));
		expect(about.getByText('Ada Lovelace (ada@example.com)')).toBeTruthy();
		expect(about.getByText('anthropic:claude-sonnet')).toBeTruthy();
		expect(about.getByText('12')).toBeTruthy();
		expect(about.getByText('Sous 1.2.3')).toBeTruthy();

		const section = screen.getByRole('region', { name: 'Sync' });
		expect(within(section).getByText(/No remote is set/v).textContent).toContain('GIT_REMOTE_URL');
		expect(within(section).getByText('3 files waiting to be committed')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Sync now' })).toBeNull();
	});
});

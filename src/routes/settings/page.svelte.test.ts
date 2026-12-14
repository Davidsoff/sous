import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNIT_STORAGE_KEY } from '#lib/ui/recipe-page.ts';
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
	it('shows the aisle file with help on the format', () => {
		show();
		expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy();
		expect(screen.getByLabelText<HTMLTextAreaElement>('Aisle list').value).toBe('[Produce]\ntomato\n');
		expect(screen.getByText(/one ingredient per line/v)).toBeTruthy();
		expect(screen.queryByRole('status', { name: 'Problems in the aisle list' })).toBeNull();
	});

	it('saves the edited text, shows how many aisles were saved and refreshes', async () => {
		const saved = '[Produce]\ntomato\n[Dairy]\nmilk\n';
		const fetch = vi.fn(async () => Response.json(pantryView(saved, 2)));
		vi.stubGlobal('fetch', fetch);
		refreshTo(show(), { aisles: pantryView(saved, 2).aisles });
		const user = userEvent.setup();
		const field = screen.getByLabelText<HTMLTextAreaElement>('Aisle list');
		await user.clear(field);
		await user.type(field, '[[Produce]{enter}tomato{enter}[[Dairy]{enter}milk');
		await user.click(screen.getByRole('button', { name: 'Save aisles' }));

		await screen.findByText('Saved 2 aisles');
		expect(fetch).toHaveBeenCalledWith('/api/pantry', expect.objectContaining({ method: 'POST' }));
		expect(body(fetch)).toEqual({ action: 'aisles', text: '[Produce]\ntomato\n[Dairy]\nmilk' });
		await waitFor(() => {
			expect(field.value).toBe(saved);
		});
		expect(kit.refresh).toHaveBeenCalledTimes(1);
	});

	it('keeps an unsaved edit when the page data refreshes', async () => {
		const view = show();
		const user = userEvent.setup();
		const field = screen.getByLabelText<HTMLTextAreaElement>('Aisle list');
		await user.type(field, 'basil');
		await view.rerender({ data: pageData({ sync: { remote: true, lastSync: null, lastError: null, pendingChanges: 0, syncing: false } }) });
		expect(field.value).toBe('[Produce]\ntomato\nbasil');
		expect(within(screen.getByRole('region', { name: 'Sync' })).getByText('Not yet')).toBeTruthy();
	});

	it('lists problems in the saved text after the refresh', async () => {
		const saved = pantryView('salt\n[Produce]\ntomato\n[produce]\n', 2);
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json(saved))
		);
		refreshTo(show(), { aisles: saved.aisles });
		await userEvent.setup().click(screen.getByRole('button', { name: 'Save aisles' }));
		const notice = await screen.findByRole('status', { name: 'Problems in the aisle list' });
		const items = within(notice)
			.getAllByRole('listitem')
			.map((li) => li.textContent);
		expect(items).toEqual(['Line 1: "salt" is not under an aisle, so it is ignored.', 'Line 4: [produce] is already on line 2.']);
	});

	it('shows problems in the file it loaded', () => {
		show(pageData({ aisles: { text: 'salt\n', categories: [] } }));
		expect(screen.getByRole('status', { name: 'Problems in the aisle list' }).textContent).toContain('"salt" is not under an aisle');
	});

	it('says why saving failed and keeps the edit', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json({ message: 'The repository is busy' }, { status: 409 }))
		);
		show();
		const user = userEvent.setup();
		const field = screen.getByLabelText<HTMLTextAreaElement>('Aisle list');
		await user.type(field, 'basil');
		await user.click(screen.getByRole('button', { name: 'Save aisles' }));
		await screen.findByText('Couldn’t save the aisles');
		expect(screen.getByText('The repository is busy')).toBeTruthy();
		expect(field.value).toBe('[Produce]\ntomato\nbasil');
		expect(kit.refresh).not.toHaveBeenCalled();
	});
});

function pantrySwitch() {
	return screen.getByRole('switch', { name: 'Pantry subtraction' });
}

describe('household', () => {
	it('says that the setting applies to the whole household and shows the current mode', () => {
		const view = show();
		const section = screen.getByRole('region', { name: 'For the whole household' });
		expect(within(section).getByRole('heading', { level: 2 }).textContent).toBe('For the whole household');
		expect(within(section).getByText(/every device/v)).toBeTruthy();
		expect(pantrySwitch().getAttribute('aria-checked')).toBe('false');
		view.unmount();
		show(pageData(householdView('subtract')));
		expect(pantrySwitch().getAttribute('aria-checked')).toBe('true');
	});

	it('turns pantry subtraction on, then off, and refreshes', async () => {
		const fetch = vi.fn(async () => Response.json(householdView('subtract')));
		vi.stubGlobal('fetch', fetch);
		const view = show();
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

	it('shows why the settings file cannot be read', () => {
		const error = 'config/sous.toml cannot be read, so pantry subtraction is off: pantry_subtraction is "hide"';
		show(pageData({ household: { settings: { pantrySubtraction: 'show' }, error } }));
		expect(screen.getByRole('status', { name: 'Problem in the household settings' }).textContent).toContain(error);
	});
});

describe('sync', () => {
	it('shows the last sync, pending changes and no error', () => {
		show();
		const section = screen.getByRole('region', { name: 'Sync' });
		const time = section.querySelector('time')!;
		expect(time.getAttribute('datetime')).toBe('2026-12-05T08:00:00.000Z');
		expect(time.textContent).not.toBe('');
		expect(within(section).getByText('2 files waiting to be committed')).toBeTruthy();
		expect(within(section).getByText('None')).toBeTruthy();
	});

	it('says when it never synced and shows the last error', () => {
		show(pageData({ sync: { remote: true, lastSync: null, lastError: 'Could not reach origin', pendingChanges: 0, syncing: false } }));
		const section = screen.getByRole('region', { name: 'Sync' });
		expect(within(section).getByText('Not yet')).toBeTruthy();
		expect(within(section).getByText('Could not reach origin').classList.contains('error')).toBe(true);
		expect(within(section).getByText('None, everything is committed')).toBeTruthy();
	});

	it('syncs now and shows the new status', async () => {
		const now = new Date();
		const status = { remote: true, lastSync: now.toISOString(), lastError: null, pendingChanges: 0, syncing: false };
		const fetch = vi.fn(async () => Response.json(status));
		vi.stubGlobal('fetch', fetch);
		refreshTo(show(), { sync: status });
		await userEvent.setup().click(screen.getByRole('button', { name: 'Sync now' }));
		await screen.findByText('Synced');
		expect(fetch).toHaveBeenCalledWith('/api/sync', expect.objectContaining({ method: 'POST' }));
		const section = screen.getByRole('region', { name: 'Sync' });
		expect(within(section).getByText('None, everything is committed')).toBeTruthy();
		expect(within(section).getByText('just now')).toBeTruthy();
		expect(kit.refresh).toHaveBeenCalledTimes(1);
	});

	it('reports a sync that ran but failed', async () => {
		const status = { remote: true, lastSync: null, lastError: 'Push rejected', pendingChanges: 1, syncing: false };
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json(status))
		);
		refreshTo(show(), { sync: status });
		await userEvent.setup().click(screen.getByRole('button', { name: 'Sync now' }));
		await screen.findByText('Sync failed');
		await waitFor(() => {
			expect(screen.getAllByText('Push rejected').length).toBeGreaterThan(0);
		});
		expect(within(screen.getByRole('region', { name: 'Sync' })).getByText('1 file waiting to be committed')).toBeTruthy();
		expect(kit.refresh).toHaveBeenCalled();
	});

	it('reports a request that failed', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json({ message: 'Sign in again' }, { status: 401 }))
		);
		show();
		await userEvent.setup().click(screen.getByRole('button', { name: 'Sync now' }));
		await screen.findByText('Couldn’t sync');
		expect(screen.getByText('Sign in again')).toBeTruthy();
		expect(kit.refresh).not.toHaveBeenCalled();
	});

	it('disables Sync now while a sync runs', () => {
		show(pageData({ sync: { remote: true, lastSync: null, lastError: null, pendingChanges: 0, syncing: true } }));
		expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Sync now' }).disabled).toBe(true);
	});

	it('explains that there is no remote and offers no sync', () => {
		show(pageData({ sync: { remote: false, lastSync: null, lastError: null, pendingChanges: 3, syncing: false } }));
		const section = screen.getByRole('region', { name: 'Sync' });
		expect(within(section).getByText(/No remote is set/v).textContent).toContain('GIT_REMOTE_URL');
		expect(within(section).getByText('3 files waiting to be committed')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Sync now' })).toBeNull();
	});
});

function unitRadio(name: string) {
	return screen.getByRole('radio', { name });
}

describe('preferences', () => {
	it('starts on the stored unit system and saves a new choice for the recipe page', async () => {
		localStorage.setItem(UNIT_STORAGE_KEY, 'metric');
		show();
		await waitFor(() => {
			expect(unitRadio('Metric').getAttribute('aria-checked')).toBe('true');
		});
		await userEvent.setup().click(unitRadio('Imperial'));
		expect(localStorage.getItem(UNIT_STORAGE_KEY)).toBe('imperial');
		expect(unitRadio('Imperial').getAttribute('aria-checked')).toBe('true');
	});

	it('starts on original units when nothing is stored', async () => {
		show();
		await waitFor(() => {
			expect(unitRadio('Original').getAttribute('aria-checked')).toBe('true');
		});
	});

	it('says when the browser will not keep the choice', async () => {
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		show();
		await userEvent.setup().click(unitRadio('Metric'));
		await screen.findByText('This browser won’t keep preferences, so the choice lasts until you reload.');
		expect(unitRadio('Metric').getAttribute('aria-checked')).toBe('true');
	});
});

describe('about', () => {
	it('shows the user, AI import, recipe count and version', () => {
		show();
		const section = screen.getByRole('region', { name: 'About' });
		expect(within(section).getByText('Ada Lovelace (ada@example.com)')).toBeTruthy();
		expect(within(section).getByText(/Off\. Set LLM_MODEL/v)).toBeTruthy();
		expect(within(section).getByText('12')).toBeTruthy();
		expect(within(section).getByText('Sous 1.2.3')).toBeTruthy();
	});

	it('names the AI model when one is set', () => {
		show(pageData({ aiModel: 'anthropic:claude-sonnet' }));
		expect(within(screen.getByRole('region', { name: 'About' })).getByText('anthropic:claude-sonnet')).toBeTruthy();
	});
});

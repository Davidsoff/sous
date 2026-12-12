import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import Page from './+page.svelte';
import { history, older, pageData, revisions } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

let fetch: Mock<(url: string, init?: RequestInit) => Promise<Response>>;
beforeEach(() => {
	fetch = vi.fn(async (url: string, init?: RequestInit) => (init?.method === 'PUT' ? Response.json({}) : revisions(url)));
	vi.stubGlobal('fetch', fetch);
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	toast.dismiss();
});

function show(data = pageData()) {
	render(OverlayHost);
	return render(Page, { data, params: { path: data.path }, form: undefined });
}

const option = (name: RegExp) => screen.getByRole('option', { name });

describe('history page', () => {
	it('lists the versions with message, author and dates, and links back to the recipe', () => {
		vi.setSystemTime(new Date('2026-12-06T12:00:00Z'));
		show();
		vi.useRealTimers();
		expect(screen.getByRole('heading', { level: 1, name: 'History of Pancakes' })).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Back to recipe' }).getAttribute('href')).toBe('/recipes/Breakfast/Pancakes');
		const options = within(screen.getByRole('listbox', { name: 'Versions' })).getAllByRole('option');
		expect(options).toHaveLength(2);
		expect(options[0].textContent).toMatch(/^More milk\s*Ada · 2 days ago\s*· .*2026.* · latest$/v);
		expect(options[1].textContent).toMatch(/^Add Pancakes\s*Bob · 2 weeks ago\s*· .*2026/v);
		expect(options[1].textContent).not.toMatch(/latest/v);
		expect(options[0].querySelector('time')?.getAttribute('datetime')).toBe(history[0].date);
		expect(screen.getByText('Choose a version to see it and what has changed since.')).toBeTruthy();
		expect(fetch).not.toHaveBeenCalled();
	});

	it('shows an empty state when the recipe has no saved versions', () => {
		show(pageData([]));
		expect(screen.getByRole('heading', { level: 2, name: 'No saved versions yet' })).toBeTruthy();
		expect(screen.queryByRole('listbox')).toBeNull();
	});

	it('loads a chosen version and shows it with what changed since', async () => {
		const user = userEvent.setup();
		show();
		await user.click(option(/Add Pancakes/v));
		expect(fetch).toHaveBeenCalledWith(
			`/api/history/Breakfast/Pancakes?rev=${history[1].hash}`,
			expect.objectContaining({ method: 'GET' })
		);
		expect(await screen.findByRole('heading', { level: 2, name: 'Add Pancakes' })).toBeTruthy();
		expect(screen.getByText(/Version b{7} by Bob/v)).toBeTruthy();
		const changes = within(screen.getByRole('list', { name: 'Changes since version bbbbbbb' })).getAllByRole('listitem');
		expect(
			changes
				.filter((li) => li.dataset.kind !== 'same')
				.map((li) => `${li.dataset.kind ?? ''} ${li.querySelector('code')?.textContent ?? ''}`)
		).toEqual(['removed Whisk @flour{200%g} with @milk{250%ml}.', 'added Whisk @flour{200%g} with @milk{300%ml}.']);
		const ingredients = within(screen.getByRole('region', { name: 'Ingredients' })).getAllByRole('listitem');
		expect(ingredients.map((li) => li.textContent.replaceAll(/\s+/gv, ' ').trim())).toContain('250 ml milk');
		expect(screen.getByRole('button', { name: 'Restore this version' })).toBeTruthy();
	});

	it('does not offer to restore the version that is already current', async () => {
		const user = userEvent.setup();
		show();
		await user.click(option(/More milk/v));
		expect(await screen.findByText('This is the current version.')).toBeTruthy();
		expect(screen.getByText(/No changes/v)).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Restore this version' })).toBeNull();
	});

	it('says when a version could not be loaded', async () => {
		fetch.mockImplementation(async () => Response.json({ message: 'Unknown version' }, { status: 404 }));
		const user = userEvent.setup();
		show();
		await user.click(option(/Add Pancakes/v));
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toBe('Couldn’t load this version: Unknown version');
	});

	it('keeps the latest choice when an earlier answer arrives late', async () => {
		let release!: () => void;
		const slow = new Promise<void>((resolve) => (release = resolve));
		fetch.mockImplementation(async (url: string) => {
			if (url.includes(history[1].hash)) await slow;
			return revisions(url);
		});
		const user = userEvent.setup();
		show();
		await user.click(option(/Add Pancakes/v));
		expect(screen.getByText('Loading version…')).toBeTruthy();
		await user.click(option(/More milk/v));
		expect(await screen.findByRole('heading', { level: 2, name: 'More milk' })).toBeTruthy();
		release();
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(screen.getByRole('heading', { level: 2, name: 'More milk' })).toBeTruthy();
		expect(screen.queryByRole('heading', { level: 2, name: 'Add Pancakes' })).toBeNull();
	});

	it('ignores a late failure for a version no longer chosen', async () => {
		let release!: () => void;
		const slow = new Promise<void>((resolve) => (release = resolve));
		fetch.mockImplementation(async (url: string) => {
			if (url.includes(history[1].hash)) {
				await slow;
				return Response.json({ message: 'Boom' }, { status: 500 });
			}
			return revisions(url);
		});
		const user = userEvent.setup();
		show();
		await user.click(option(/Add Pancakes/v));
		await user.click(option(/More milk/v));
		await screen.findByRole('heading', { level: 2, name: 'More milk' });
		release();
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('restores a version after confirmation and opens the recipe', async () => {
		const user = userEvent.setup();
		show();
		await user.click(option(/Add Pancakes/v));
		await user.click(await screen.findByRole('button', { name: 'Restore this version' }));
		const dialog = await screen.findByRole('alertdialog', { name: 'Restore Pancakes to this version?' });
		const confirm = within(dialog).getByRole('button', { name: 'Yes, restore' });
		expect(confirm.dataset.agentConfirm).toBe('Replaces the recipe Pancakes with version bbbbbbb');
		await user.click(confirm);
		await waitFor(() => {
			expect(kit.navigate).toHaveBeenCalledWith('/recipes/Breakfast/Pancakes');
		});
		const put = fetch.mock.calls.find(([, init]) => init?.method === 'PUT') as [string, RequestInit];
		expect(put[0]).toBe('/api/recipes/Breakfast/Pancakes');
		expect(JSON.parse(put[1].body as string)).toEqual({ text: older, message: 'Restore Breakfast/Pancakes to bbbbbbb' });
		expect(await screen.findByText('Restored Pancakes to version bbbbbbb')).toBeTruthy();
	});

	it('does nothing when the restore is cancelled', async () => {
		const user = userEvent.setup();
		show();
		await user.click(option(/Add Pancakes/v));
		await user.click(await screen.findByRole('button', { name: 'Restore this version' }));
		await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
		await waitFor(() => {
			expect(screen.queryByRole('alertdialog')).toBeNull();
		});
		expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
		expect(kit.navigate).not.toHaveBeenCalled();
	});

	it('shows the server’s message when the restore fails and stays on the page', async () => {
		fetch.mockImplementation(async (url: string, init?: RequestInit) =>
			init?.method === 'PUT' ? Response.json({ message: 'Repository is busy' }, { status: 409 }) : revisions(url)
		);
		const user = userEvent.setup();
		show();
		await user.click(option(/Add Pancakes/v));
		await user.click(await screen.findByRole('button', { name: 'Restore this version' }));
		await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Yes, restore' }));
		expect(await screen.findByText('Couldn’t restore Pancakes')).toBeTruthy();
		expect(screen.getByText('Repository is busy')).toBeTruthy();
		expect(kit.navigate).not.toHaveBeenCalled();
		const button = screen.getByRole('button', { name: 'Restore this version' });
		expect(button.hasAttribute('disabled') || button.getAttribute('aria-disabled') === 'true').toBe(false);
	});
});

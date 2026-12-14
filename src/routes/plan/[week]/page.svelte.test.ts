import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Page from './+page.svelte';
import { pageProps, weekView } from './test-data';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

let fetch: ReturnType<typeof vi.fn>;
beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(2026, 11, 2, 12));
	fetch = vi.fn(async () => Response.json({ ok: true }));
	vi.stubGlobal('fetch', fetch);
	kit.refresh.mockClear();
});
afterEach(() => {
	toast.dismiss();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function sent(): { url: string; body: Record<string, unknown> } {
	const [url, init] = fetch.mock.calls.at(-1) as [string, RequestInit];
	return { url, body: JSON.parse(typeof init.body === 'string' ? init.body : '') as Record<string, unknown> };
}

function show(view = weekView()) {
	render(OverlayHost);
	render(Page, pageProps(view));
	return userEvent.setup();
}

describe('week plan page', () => {
	it('shows the week with its days, meals and navigation', () => {
		show();
		expect(screen.getByRole('heading', { level: 1, name: 'Week 49, 2026' })).toBeTruthy();
		expect(screen.getByText('30 Nov – 6 Dec 2026')).toBeTruthy();
		for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
			expect(screen.getByRole('region', { name: new RegExp(`^${day}`) })).toBeTruthy();
		}
		const today = screen.getByRole('region', { name: /^Wednesday/v });
		expect(today.getAttribute('aria-current')).toBe('date');
		expect(within(today).getByText('Today')).toBeTruthy();
		expect(screen.getByRole('region', { name: /^Tuesday/v }).getAttribute('aria-current')).toBeNull();

		const tuesday = within(screen.getByRole('region', { name: /^Tuesday/v }));
		expect(tuesday.getByRole('heading', { level: 3, name: 'Dinner' })).toBeTruthy();
		expect(tuesday.getByRole('heading', { level: 3, name: 'Meal' })).toBeTruthy();
		expect(tuesday.getByRole('link', { name: 'Pasta' }).getAttribute('href')).toBe('/recipes/Mains/Pasta');
		expect(tuesday.getByText('4 servings')).toBeTruthy();
		expect(tuesday.getByText('Recipe not found')).toBeTruthy();
		expect(tuesday.queryByRole('link', { name: 'Gone' })).toBeNull();
		expect(screen.getAllByText('Nothing planned')).toHaveLength(6);

		expect(screen.getByRole('link', { name: 'Previous week' }).getAttribute('href')).toBe('/plan/2026-W48');
		expect(screen.getByRole('link', { name: 'Next week' }).getAttribute('href')).toBe('/plan/2026-W50');
		expect(screen.getByRole('link', { name: 'This week' }).getAttribute('aria-disabled')).toBe('true');

		const other = within(screen.getByRole('region', { name: 'Other days in this plan' }));
		expect(other.getByRole('heading', { name: 'Feast day' })).toBeTruthy();
		expect(other.getByText('Brunch:')).toBeTruthy();
		expect(other.getByRole('link', { name: 'Tomato soup' }).getAttribute('href')).toBe('/recipes/Soup');
		expect(other.getByText('(4 servings)')).toBeTruthy();
	});

	it('links back to this week from another week and leaves out an empty other section', () => {
		show(weekView({ week: '2026-W51', other: [] }));
		expect(screen.getByRole('link', { name: 'This week' }).getAttribute('href')).toBe('/plan/2026-W49');
		expect(screen.getByRole('link', { name: 'This week' }).getAttribute('aria-disabled')).toBeNull();
		expect(screen.queryByRole('region', { name: 'Other days in this plan' })).toBeNull();
	});

	it('adds something other than a recipe to a day', async () => {
		const user = show();
		await user.click(screen.getByRole('button', { name: 'Add meal on Thursday' }));
		const dialog = await screen.findByRole('dialog', { name: 'Add a meal on Thursday' });
		await user.click(within(dialog).getByRole('radio', { name: 'Something else' }));
		await user.type(within(dialog).getByRole('textbox', { name: 'Dish or note' }), 'Leftovers');
		await user.click(within(dialog).getByRole('button', { name: 'Add to plan' }));

		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalled();
		});
		expect(sent()).toEqual({ url: '/api/plan', body: { action: 'add', date: '2026-12-03', label: 'Dinner', name: 'Leftovers' } });
		expect(await screen.findByText('Planned Leftovers on Thursday')).toBeTruthy();
		await waitFor(() => {
			expect(screen.queryByRole('dialog', { name: 'Add a meal on Thursday' })).toBeNull();
		});
	});

	it('asks for a recipe or a note before adding, and shows what the server says', async () => {
		const user = show();
		await user.click(screen.getByRole('button', { name: 'Add meal on Friday' }));
		const dialog = await screen.findByRole('dialog', { name: 'Add a meal on Friday' });
		await user.click(within(dialog).getByRole('button', { name: 'Add to plan' }));
		expect(await within(dialog).findByRole('alert')).toHaveProperty('textContent', 'Choose a recipe to add.');

		await user.click(within(dialog).getByRole('radio', { name: 'Something else' }));
		await user.click(within(dialog).getByRole('button', { name: 'Add to plan' }));
		await waitFor(() => {
			expect(within(dialog).getByRole('alert').textContent).toBe('Write what to add, like Leftovers.');
		});
		expect(fetch).not.toHaveBeenCalled();

		fetch.mockResolvedValueOnce(Response.json({ message: 'Name what to add' }, { status: 400 }));
		await user.type(within(dialog).getByRole('textbox', { name: 'Dish or note' }), 'Pizza');
		await user.click(within(dialog).getByRole('button', { name: 'Add to plan' }));
		await waitFor(() => {
			expect(within(dialog).getByRole('alert').textContent).toBe('Name what to add');
		});
		expect(kit.refresh).not.toHaveBeenCalled();
		expect(screen.getByRole('dialog', { name: 'Add a meal on Friday' })).toBeTruthy();

		await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
		await waitFor(() => {
			expect(screen.queryByRole('dialog', { name: 'Add a meal on Friday' })).toBeNull();
		});
	});

	it('removes an entry after asking', async () => {
		const user = show();
		await user.click(screen.getByRole('button', { name: 'Actions for Pasta on Tuesday' }));
		expect(screen.getByRole('menuitem', { name: 'Cook' }).getAttribute('href')).toBe('/cook/Mains/Pasta?servings=4');
		expect(screen.getByRole('menuitem', { name: 'Open recipe' }).getAttribute('href')).toBe('/recipes/Mains/Pasta');
		await user.click(screen.getByRole('menuitem', { name: 'Remove' }));
		const question = await screen.findByRole('alertdialog', { name: 'Remove Pasta from Tuesday?' });
		await user.click(within(question).getByRole('button', { name: 'Keep it' }));
		expect(fetch).not.toHaveBeenCalled();

		await user.click(screen.getByRole('button', { name: 'Actions for Gone on Tuesday' }));
		expect(screen.queryByRole('menuitem', { name: 'Cook' })).toBeNull();
		await user.click(screen.getByRole('menuitem', { name: 'Remove' }));
		await user.click(await screen.findByRole('button', { name: 'Remove from plan' }));
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalled();
		});
		expect(sent()).toEqual({ url: '/api/plan', body: { action: 'remove', date: '2026-12-01', meal: 0, entry: 1 } });
		expect(await screen.findByText('Removed Gone from Tuesday')).toBeTruthy();
	});

	it('says when removing fails', async () => {
		fetch.mockResolvedValueOnce(Response.json({ message: 'That meal is no longer planned' }, { status: 404 }));
		const user = show();
		await user.click(screen.getByRole('button', { name: 'Actions for Bread on Tuesday' }));
		await user.click(screen.getByRole('menuitem', { name: 'Remove' }));
		await user.click(await screen.findByRole('button', { name: 'Remove from plan' }));
		expect(await screen.findByText('Couldn’t remove Bread')).toBeTruthy();
		expect(screen.getByText('That meal is no longer planned')).toBeTruthy();
		expect(sent().body).toEqual({ action: 'remove', date: '2026-12-01', meal: 1, entry: 0 });
		expect(kit.refresh).not.toHaveBeenCalled();
	});

	it('moves an entry to another meal', async () => {
		const user = show();
		await user.click(screen.getByRole('button', { name: 'Actions for Pasta on Tuesday' }));
		await user.click(screen.getByRole('menuitem', { name: 'Move to another day…' }));
		const dialog = await screen.findByRole('dialog', { name: 'Move Pasta' });
		expect(within(dialog).getByText('Planned on Tuesday 1 Dec.')).toBeTruthy();
		expect(within(dialog).getByRole('combobox', { name: 'Meal' }).textContent).toContain('Dinner');
		await user.click(within(dialog).getByRole('button', { name: 'Move meal' }));
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalled();
		});
		expect(sent()).toEqual({
			url: '/api/plan',
			body: { action: 'move', date: '2026-12-01', meal: 0, entry: 0, toDate: '2026-12-01', toLabel: 'Dinner' }
		});
		expect(await screen.findByText('Moved Pasta to Tuesday 1 Dec')).toBeTruthy();
	});

	it('adds the week to the shopping list', async () => {
		const user = show();
		await user.click(screen.getByRole('button', { name: 'Add this week to shopping list' }));
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalled();
		});
		expect(sent()).toEqual({ url: '/api/shopping', body: { action: 'add-recipes', recipes: [{ path: 'Plans/2026-W49.menu' }] } });
		expect(await screen.findByText('Added Week 49, 2026 to the shopping list')).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Open shopping list' }).getAttribute('href')).toBe('/shopping');
	});

	it('says when the shopping list could not be changed', async () => {
		fetch.mockResolvedValueOnce(Response.json({ message: 'Plans/2026-W49.menu does not exist' }, { status: 404 }));
		const user = show();
		await user.click(screen.getByRole('button', { name: 'Add this week to shopping list' }));
		expect(await screen.findByText('Couldn’t add Week 49, 2026 to the shopping list')).toBeTruthy();
		expect(screen.getByText('Plans/2026-W49.menu does not exist')).toBeTruthy();
		expect(kit.refresh).not.toHaveBeenCalled();
	});

	it('has nothing to shop for in an empty week', () => {
		show(weekView({ exists: false, days: weekView().days.map((day) => ({ ...day, meals: [] })), other: [] }));
		expect(screen.getByRole('button', { name: 'Add this week to shopping list' }).hasAttribute('disabled')).toBe(true);
		expect(screen.getAllByText('Nothing planned')).toHaveLength(7);
	});

	it('shows the dinner servings of the week and of each day', () => {
		show();
		expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Dinner servings for this week' }).value).toBe('4');
		expect(screen.getByText('Every dinner recipe this week uses this number. Change a single day on its card.')).toBeTruthy();
		expect(within(screen.getByRole('region', { name: /^Friday/v })).getByText('Dinner for 6 (changed)')).toBeTruthy();
		expect(within(screen.getByRole('region', { name: /^Monday/v })).getByText('Dinner for 4')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Change dinner on Sunday' })).toBeTruthy();
	});

	it('sets the dinner servings of the week', async () => {
		const user = show();
		const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Dinner servings for this week' });
		await user.clear(input);
		await user.type(input, '1');
		await user.tab();
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalled();
		});
		expect(sent()).toEqual({ url: '/api/plan', body: { action: 'set-dinner-servings', week: '2026-W49', servings: 1 } });
		expect(await screen.findByText('Dinners in Week 49, 2026 are for 1 serving')).toBeTruthy();
	});

	it('clears the dinner servings of the week', async () => {
		const user = show();
		await user.click(screen.getByRole('button', { name: 'Clear the week default' }));
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalled();
		});
		expect(sent()).toEqual({ url: '/api/plan', body: { action: 'set-dinner-servings', week: '2026-W49', servings: null } });
		expect(await screen.findByText("Dinners in Week 49, 2026 use each recipe's servings")).toBeTruthy();
	});

	it('leaves the week alone when the value does not change, and says when a change fails', async () => {
		const user = show(weekView({ dinnerServings: null }));
		expect(screen.getByText('Not set: each dinner recipe keeps its own servings.')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Clear the week default' })).toBeNull();
		const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Dinner servings for this week' });
		expect(input.value).toBe('');
		await user.click(input);
		await user.tab();
		expect(fetch).not.toHaveBeenCalled();

		fetch.mockResolvedValueOnce(Response.json({ message: '"servings" must be 100 or less' }, { status: 400 }));
		await user.type(input, '5');
		await user.tab();
		expect(await screen.findByText('Couldn’t change the dinner servings')).toBeTruthy();
		expect(screen.getByText('"servings" must be 100 or less')).toBeTruthy();
		expect(kit.refresh).not.toHaveBeenCalled();
	});
});

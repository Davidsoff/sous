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
	it('says why Sous cannot read the week, and offers no change', () => {
		const days = weekView().days.map((day) => ({ ...day, meals: [] }));
		show(weekView({ problem: 'The week menu cannot be read: EISDIR', days, other: [] }));
		expect(screen.getByRole('note', { name: 'Couldn’t read this week’s plan' }).textContent).toContain('EISDIR');
		expect(screen.getAllByRole('button').filter((button) => !button.hasAttribute('disabled'))).toEqual([]);
		expect(screen.getByRole('link', { name: 'Next week' })).toBeTruthy();
	});

	it('shows the week with today, the navigation and the other days of the plan file', () => {
		const recipe = { kind: 'recipe', image: null, quantity: null, amountText: '', cookServings: null } as const;
		show(
			weekView({
				other: [
					{
						name: 'Feast day',
						date: '2026-12-24',
						meals: [
							{
								label: null,
								entries: [
									{ ...recipe, path: 'Soup', name: 'Soup', title: 'Tomato soup', amountText: '4 servings', found: true },
									{ ...recipe, path: 'Gone', name: 'Gone', title: 'Gone', found: false },
									{
										kind: 'ingredient',
										path: null,
										name: 'Bread',
										title: 'Bread',
										image: null,
										quantity: null,
										amountText: '',
										cookServings: null,
										found: true
									}
								]
							}
						]
					},
					{
						name: null,
						date: null,
						meals: [{ label: 'Brunch', entries: [{ ...recipe, path: 'Bread', name: 'Bread', title: 'Bread', found: true }] }]
					}
				]
			})
		);
		expect(screen.getByRole('heading', { level: 1, name: 'Week 49, 2026' })).toBeTruthy();
		expect(screen.getByText('30 Nov – 6 Dec 2026')).toBeTruthy();
		const today = screen.getByRole('region', { name: /^Wednesday/v });
		expect(today.getAttribute('aria-current')).toBe('date');
		expect(screen.getByRole('region', { name: /^Tuesday/v }).getAttribute('aria-current')).toBeNull();
		expect(screen.getByRole('link', { name: 'Previous week' }).getAttribute('href')).toBe('/plan/2026-W48');
		expect(screen.getByRole('link', { name: 'Next week' }).getAttribute('href')).toBe('/plan/2026-W50');
		expect(screen.getByRole('link', { name: 'This week' }).getAttribute('aria-disabled')).toBe('true');

		const other = within(screen.getByRole('region', { name: 'Other days in this plan' }));
		const days = other.getAllByRole('listitem').map((day) => day.textContent.replaceAll(/\s+/gv, ' ').trim());
		expect(days).toEqual(['Feast day 24 Dec Meal: Tomato soup (4 servings) , Gone Recipe not found, Bread', 'No day given Brunch: Bread']);
		expect(other.getByRole('link', { name: 'Tomato soup' }).getAttribute('href')).toBe('/recipes/Soup');
		expect(other.getAllByRole('link')).toHaveLength(2);
		expect(other.getByText('Recipe not found').querySelector('svg')).toBeTruthy();
	});
	it('links back to this week from another week, and has nothing to shop for in an empty week', () => {
		show(weekView({ week: '2026-W51', exists: false, days: weekView().days.map((day) => ({ ...day, meals: [] })), other: [] }));
		expect(screen.getByRole('button', { name: 'Add this week to shopping list' }).hasAttribute('disabled')).toBe(true);
		expect(screen.getByRole('link', { name: 'This week' }).getAttribute('href')).toBe('/plan/2026-W49');
		expect(screen.getByRole('link', { name: 'This week' }).getAttribute('aria-disabled')).toBeNull();
		expect(screen.queryByRole('region', { name: 'Other days in this plan' })).toBeNull();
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

	it('clears the dinner servings of the week', async () => {
		const user = show(weekView({ dinnerServings: 1 }));
		expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Dinner servings for this week' }).value).toBe('1');
		expect(screen.getByText('serving')).toBeTruthy();
		expect(screen.getByText('Every dinner recipe this week uses this number. Change a single day on its card.')).toBeTruthy();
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
		await user.clear(input);
		await user.tab();
		expect(fetch).toHaveBeenCalledTimes(1);
	});
});

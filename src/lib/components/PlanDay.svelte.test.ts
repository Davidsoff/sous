import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createDialogController } from '@ui-sdk/svelte/dialog';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import PlanDay from './PlanDay.svelte';
import { createConfirmDialog } from './confirm-dialog.svelte';
import MoveMealDialog, { type MovePayload } from './MoveMealDialog.svelte';
import type { PlanDay as Day } from '../server/services/plan';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

let fetch: ReturnType<typeof vi.fn>;
beforeEach(() => {
	fetch = vi.fn(async () => Response.json({ ok: true }));
	vi.stubGlobal('fetch', fetch);
	kit.refresh.mockClear();
});
afterEach(() => {
	toast.dismiss();
	vi.unstubAllGlobals();
});

const factor = { value: { kind: 'number' as const, value: 2 }, unit: null, scalable: true };

const saturday: Day = {
	date: '2026-12-05',
	name: 'Saturday',
	dinner: { servings: null, changed: false },
	meals: [
		{
			label: 'Lunch',
			entries: [
				{ kind: 'recipe', path: 'Soup', name: 'Soup', title: 'Tomato soup', image: null, quantity: factor, found: true },
				{ kind: 'recipe', path: 'Bread', name: 'Bread', title: 'Bread', image: null, quantity: factor, found: true },
				{
					kind: 'ingredient',
					path: null,
					name: 'Cheese',
					title: 'Cheese',
					image: null,
					quantity: { value: { kind: 'number', value: 200 }, unit: 'g', scalable: true },
					found: true
				},
				{ kind: 'recipe', path: 'Gone', name: 'Gone', title: 'Gone', image: null, quantity: null, found: false }
			]
		}
	]
};

function setup(day: Day, isToday: boolean, isConfirmed = true) {
	const mover = createDialogController<MovePayload>();
	const confirmRemove = vi.fn(async () => isConfirmed);
	render(OverlayHost);
	render(PlanDay, {
		week: '2026-W49',
		weekServings: null,
		day,
		today: isToday,
		recipes: [
			{ path: 'Soup', title: 'Tomato soup', folder: '', image: null, servings: 4, tags: [], ingredients: [] },
			{ path: 'Bread', title: 'Bread', folder: '', image: null, servings: null, tags: [], ingredients: [] }
		],
		servingsOf: new Map([
			['Soup', 4],
			['Bread', null]
		]),
		labels: ['Lunch'],
		mover,
		confirmRemove: Object.assign(confirmRemove, { controller: createConfirmDialog().controller })
	});
	return { user: userEvent.setup(), mover, confirmRemove };
}

async function menu(user: ReturnType<typeof userEvent.setup>, title: string) {
	await user.click(screen.getByRole('button', { name: `Actions for ${title} on Saturday` }));
	return within(await screen.findByRole('menu'));
}

test('shows a day with scaled recipes, items and missing recipes, and their actions, and opens the move dialog', async () => {
	const { user, mover } = setup(saturday, true);
	render(MoveMealDialog, { controller: mover, labels: ['Lunch'] });
	const region = screen.getByRole('region', { name: 'Saturday 5 Dec Today' });
	const day = within(region);
	expect(region.getAttribute('aria-current')).toBe('date');
	expect(day.getByText('8 servings')).toBeTruthy();
	expect(day.getByText('× 2')).toBeTruthy();
	expect(day.getByText('200 g')).toBeTruthy();
	expect(day.getByText('Recipe not found')).toBeTruthy();
	expect(day.getByRole('link', { name: 'Tomato soup' }).getAttribute('href')).toBe('/recipes/Soup');
	expect(day.queryByRole('link', { name: 'Gone' })).toBeNull();
	expect(day.queryByText('Nothing planned')).toBeNull();
	expect(day.getByText('Dinner as each recipe serves')).toBeTruthy();

	const soup = await menu(user, 'Tomato soup');
	expect(soup.getByRole('menuitem', { name: 'Cook' }).getAttribute('href')).toBe('/cook/Soup?servings=8');
	expect(soup.getByRole('menuitem', { name: 'Open recipe' }).getAttribute('href')).toBe('/recipes/Soup');
	await user.keyboard('{Escape}');
	for (const title of ['Cheese', 'Gone']) {
		const items = await menu(user, title);
		expect(items.getAllByRole('menuitem').map((item) => item.textContent.trim())).toEqual(['Move to another day…', 'Remove']);
		await user.keyboard('{Escape}');
	}
	const cheese = await menu(user, 'Cheese');
	await user.click(cheese.getByRole('menuitem', { name: 'Move to another day…' }));
	expect(await screen.findByRole('dialog', { name: 'Move Cheese' })).toBeTruthy();
	expect(mover.getPayload()).toEqual({ ref: { date: '2026-12-05', meal: 0, entry: 2 }, title: 'Cheese', label: 'Lunch' });
});

test('shows an empty day that is not today, with a dialog to add a meal', async () => {
	const { user } = setup({ ...saturday, meals: [], dinner: { servings: 3, changed: false } }, false);
	const day = screen.getByRole('region', { name: 'Saturday 5 Dec' });
	expect(day.hasAttribute('aria-current')).toBe(false);
	expect(within(day).getByText('Nothing planned')).toBeTruthy();
	await user.click(within(day).getByRole('button', { name: 'Add meal on Saturday' }));
	const dialog = within(await screen.findByRole('dialog', { name: 'Add a meal on Saturday' }));
	expect(dialog.getByText('Saturday 5 Dec')).toBeTruthy();
});

test('removes an entry only once a person confirms', async () => {
	const { user, confirmRemove } = setup(saturday, true, false);
	const bread = await menu(user, 'Bread');
	await user.click(bread.getByRole('menuitem', { name: 'Remove' }));
	await waitFor(() => {
		expect(confirmRemove).toHaveBeenCalledWith({
			title: 'Remove Bread from Saturday?',
			description: 'It comes off the plan. The recipe itself stays in your library.',
			confirmLabel: 'Remove from plan',
			cancelLabel: 'Keep it',
			agentConfirm: 'Removes Bread from the plan for Saturday'
		});
	});
	expect(fetch).not.toHaveBeenCalled();

	confirmRemove.mockResolvedValue(true);
	const again = await menu(user, 'Bread');
	await user.click(again.getByRole('menuitem', { name: 'Remove' }));
	expect(await screen.findByText('Removed Bread from Saturday')).toBeTruthy();
	const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
	expect(url).toBe('/api/plan');
	expect(JSON.parse(init.body as string)).toEqual({ action: 'remove', date: '2026-12-05', meal: 0, entry: 1 });
	expect(kit.refresh).toHaveBeenCalled();
});

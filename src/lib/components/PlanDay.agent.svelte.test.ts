import { render, screen, waitFor, within } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { createDialogController } from '@ui-sdk/svelte/dialog';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, expect, test, vi, type Mock } from 'vitest';
import PlanDay from './PlanDay.svelte';
import { createConfirmDialog } from './confirm-dialog.svelte';
import MoveMealDialog, { type MovePayload } from './MoveMealDialog.svelte';
import type { PlanDay as Day } from '../server/services/plan';
import { recordFollowedLinks } from '../../test/follow';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

const followed = recordFollowedLinks();

let fetch: Mock<(url: string, init: RequestInit) => Promise<Response>>;
beforeEach(() => {
	fetch = vi.fn(async () => Response.json({ ok: true }));
	vi.stubGlobal('fetch', fetch);
});
afterEach(() => {
	toast.dismiss();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

const agent = createAgent({ allow: () => true });

function entries() {
	return agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
}

const factor = { value: { kind: 'number' as const, value: 2 }, unit: null, scalable: true };

const saturday: Day = {
	date: '2026-12-05',
	name: 'Saturday',
	dinner: { servings: null, changed: false },
	meals: [
		{
			label: 'Lunch',
			entries: [
				{
					ref: 'soup',
					kind: 'recipe',
					path: 'Soup',
					name: 'Soup',
					title: 'Tomato soup',
					image: null,
					quantity: factor,
					amountText: '8 servings',
					cookServings: 8,
					found: true
				},
				{
					ref: 'bread',
					kind: 'recipe',
					path: 'Bread',
					name: 'Bread',
					title: 'Bread',
					image: null,
					quantity: factor,
					amountText: '× 2',
					cookServings: null,
					found: true
				},
				{
					ref: 'cheese',
					kind: 'ingredient',
					path: null,
					name: 'Cheese',
					title: 'Cheese',
					image: null,
					quantity: { value: { kind: 'number', value: 200 }, unit: 'g', scalable: true },
					amountText: '200 g',
					cookServings: null,
					found: true
				},
				{
					ref: 'gone',
					kind: 'recipe',
					path: 'Gone',
					name: 'Gone',
					title: 'Gone',
					image: null,
					quantity: null,
					amountText: '',
					cookServings: null,
					found: false
				}
			]
		}
	]
};

function show(day: Day, isToday: boolean, isConfirmed = true) {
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
		labels: ['Lunch'],
		mover,
		confirmRemove: Object.assign(confirmRemove, { controller: createConfirmDialog().controller })
	});
	return { mover, confirmRemove };
}

async function act(ref: string, action: 'press' | 'setOpen', options: unknown[] = []) {
	const result = await agent.act({ steps: [{ ref, action, args: options }] });
	expect(result.ok, result.error?.message).toBe(true);
}

test('an agent can read a day, cook or open a planned recipe, and move an entry to another day', async () => {
	const { mover } = show(saturday, true);
	render(MoveMealDialog, { controller: mover, labels: ['Lunch'] });

	for (const entry of entries()) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries().map((entry) => [entry.component, entry.label, entry.row])).toEqual([
		['popover', 'Change dinner on Saturday', 'Dinner as each recipe serves'],
		['button', 'Open Tomato soup on Saturday', '8 servings'],
		['menu', 'Actions for Tomato soup on Saturday', 'Open Tomato soup on Saturday 8 servings'],
		['button', 'Open Bread on Saturday', '× 2'],
		['menu', 'Actions for Bread on Saturday', 'Open Bread on Saturday × 2'],
		['menu', 'Actions for Cheese on Saturday', 'Cheese 200 g'],
		['menu', 'Actions for Gone on Saturday', 'Gone Recipe not found'],
		['dialog', 'Add dish on Saturday', undefined]
	]);
	const region = screen.getByRole('region', { name: 'Saturday 5 Dec Today' });
	const day = within(region);
	expect(region.getAttribute('aria-current')).toBe('date');
	expect(region.dataset['day']).toBe('Sat');
	expect(day.queryByText('Nothing planned')).toBeNull();
	expect(day.getByText('Recipe not found').querySelector('svg')).toBeTruthy();

	await act('Open Tomato soup on Saturday', 'press');
	await act('Actions for Tomato soup on Saturday', 'press', ['Cook']);
	await act('Actions for Tomato soup on Saturday', 'press', ['Open recipe']);
	expect(followed).toEqual(['/recipes/Soup', '/cook/Soup?servings=8', '/recipes/Soup']);
	for (const title of ['Cheese', 'Gone']) {
		await act(`Actions for ${title} on Saturday`, 'setOpen', [true]);
		expect(entries().find((entry) => entry.label === `Actions for ${title} on Saturday`)?.buttons).toEqual([
			'Move to another day…',
			'Remove'
		]);
		await act(`Actions for ${title} on Saturday`, 'setOpen', [false]);
	}

	await act('Actions for Cheese on Saturday', 'press', ['Move to another day…']);
	expect(await screen.findByRole('dialog', { name: 'Move Cheese' })).toBeTruthy();
	const lunch = { date: '2026-12-05', label: 'Lunch' };
	expect(mover.getPayload()).toEqual({ ...lunch, ref: 'cheese', title: 'Cheese', servings: null, recipeServings: null });
	mover.close();
	await act('Actions for Tomato soup on Saturday', 'press', ['Move to another day…']);
	expect(mover.getPayload()).toEqual({ ...lunch, ref: 'soup', title: 'Tomato soup', servings: 8, recipeServings: 4 });
});

test('an agent can open the add dish dialog of an empty day that is not today', async () => {
	show({ ...saturday, meals: [], dinner: { servings: 3, changed: false } }, false);
	const day = screen.getByRole('region', { name: 'Saturday 5 Dec' });
	expect(day.hasAttribute('aria-current')).toBe(false);
	expect(day.dataset['day']).toBe('Sat');
	expect(within(day).getByText('Nothing planned')).toBeTruthy();
	expect(entries().map((entry) => entry.label)).toEqual(['Change dinner on Saturday', 'Add dish on Saturday']);

	await act('Add dish on Saturday', 'press');
	const dialog = entries().find((entry) => entry.component === 'dialog');
	expect(dialog?.label).toBe('Add a dish on Saturday');
	expect(dialog?.text?.at(1)).toBe('Saturday 5 Dec');
});

test('an agent removes an entry only once a person confirms', async () => {
	const { confirmRemove } = show(saturday, true, false);
	await act('Actions for Bread on Saturday', 'press', ['Remove']);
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
	fetch.mockResolvedValueOnce(Response.json({ message: 'That dish is no longer planned' }, { status: 404 }));
	await act('Actions for Bread on Saturday', 'press', ['Remove']);
	expect(await screen.findByText('That dish is no longer planned')).toBeTruthy();
	expect(kit.refresh).toHaveBeenCalledTimes(1);

	await act('Actions for Bread on Saturday', 'press', ['Remove']);
	expect(await screen.findByText('Removed Bread from Saturday')).toBeTruthy();
	const [url, init] = fetch.mock.calls.at(0) ?? [];
	expect(url).toBe('/api/plan');
	expect(JSON.parse(init?.body as string)).toEqual({ action: 'remove', ref: 'bread' });
	expect(kit.refresh).toHaveBeenCalledTimes(2);
});

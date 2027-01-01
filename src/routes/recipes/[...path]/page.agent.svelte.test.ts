import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import { weekView } from '../../plan/[week]/test-data';
import { layoutData } from '../../test-layout-data';
import { LOADED_WEEKS, LoadedWeeks } from '#lib/ui/current-weeks.svelte.ts';
import Page from './+page.svelte';
import type { PageProps } from './$types';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	toast.dismiss();
});

let isApprove = false;
const agent = createAgent({ allow: (step) => !step.confirm || isApprove });

const text = `---
title: Pancakes
servings: 2
---
Whisk @flour{200%g} with @milk{250%ml} and serve with @./Sauces/Syrup{2%tbsp}.
`;
const parsed = parseRecipe(text);
const data = {
	...layoutData({ today: '2026-12-07' }),
	path: 'Pancakes',
	text,
	parsed,
	summary: {
		path: 'Pancakes',
		name: 'Pancakes',
		folder: '',
		title: 'Pancakes',
		description: null,
		tags: [],
		image: null,
		servings: 2,
		yield: [],
		totalTime: null,
		course: null,
		cuisine: null,
		ingredients: [],
		hasErrors: false
	},
	servings: null
} as PageProps['data'];

function show(props: Partial<PageProps['data']> = {}, loaded = new LoadedWeeks()) {
	render(OverlayHost);
	const context = new Map([[LOADED_WEEKS, loaded]]);
	return render(Page, { props: { data: { ...data, ...props }, params: { path: 'Pancakes' }, form: undefined }, context });
}

test('an agent can scale the recipe and add it to the shopping list and the plan', async () => {
	const fetch = vi.fn(async () => Response.json({}));
	vi.stubGlobal('fetch', fetch);
	show();

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Cook', 'Add to shopping list', 'Add to plan', 'Edit', 'More actions', 'Servings', 'Units', 'Syrup']) {
		expect(labels, `${label} is missing from the snapshot`).toContain(label);
	}

	const result = await agent.act({
		steps: [
			{ ref: 'Servings', action: 'setValue', args: [6] },
			{ ref: 'Units', action: 'setValue', args: ['Metric'] },
			{ ref: 'Add to shopping list', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	await waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	expect(fetch).toHaveBeenCalledWith('/api/shopping', expect.objectContaining({ method: 'POST' }));
	expect(JSON.parse((fetch.mock.calls[0] as unknown as [string, { body: string }])[1].body)).toEqual({
		action: 'add-recipes',
		recipes: [{ path: 'Pancakes', quantity: '6%servings' }]
	});
	expect(await screen.findByText('Added Pancakes to the shopping list')).toBeTruthy();
	expect(screen.getByRole('link', { name: 'Open shopping list' }).getAttribute('href')).toBe('/shopping');

	const planned = await agent.act({
		steps: [
			{ ref: 'Add to plan', action: 'press' },
			{ ref: 'Plan Pancakes', action: 'press', args: ['Plan dish'] }
		]
	});
	expect(planned.ok, planned.error?.message).toBe(true);
	await waitFor(() => {
		expect(fetch).toHaveBeenLastCalledWith('/api/plan', expect.anything());
	});
	expect(JSON.parse((fetch.mock.calls.at(-1) as unknown as [string, { body: string }])[1].body)).toMatchObject({
		action: 'add',
		path: 'Pancakes',
		quantity: '6%servings'
	});
});

test('an agent needs a person to delete the recipe', async () => {
	const fetch = vi.fn(async () => new Response(null, { status: 204 }));
	vi.stubGlobal('fetch', fetch);
	show();

	const remove = {
		steps: [
			{ ref: 'More actions', action: 'press', args: ['Delete'] },
			{ ref: 'Delete Pancakes?', action: 'press', args: ['Delete forever'] }
		]
	};
	isApprove = false;
	const refused = await agent.act(remove);
	expect(refused.ok).toBe(false);
	expect(fetch).not.toHaveBeenCalled();

	isApprove = true;
	const result = await agent.act(remove);
	expect(result.ok, result.error?.message).toBe(true);
	await waitFor(() => {
		expect(kit.navigate).toHaveBeenCalledWith('/');
	});
	expect(fetch).toHaveBeenCalledWith('/api/recipes/Pancakes', expect.objectContaining({ method: 'DELETE' }));
	expect(await screen.findByText('Deleted Pancakes')).toBeTruthy();
});

function weekWith(planned: Map<string, string>) {
	const view = weekView();
	const entry = {
		ref: 'pancakes',
		kind: 'recipe' as const,
		name: 'Pancakes',
		title: 'Pancakes',
		image: null,
		quantity: null,
		amountText: '2 servings',
		cookServings: null,
		found: true
	};
	const days = view.days.map((day) => {
		const path = planned.get(day.date);
		return { ...day, meals: path === undefined ? [] : [{ label: 'Lunch', entries: [{ ...entry, path }] }] };
	});
	return { ...view, days };
}

function textLabels() {
	const texts = agent.snapshot().filter((entry) => entry.component === 'text');
	return texts.map((entry) => entry.label);
}

test('an agent reads each day of the current week on which the recipe is planned', async () => {
	// Sunday 6 December in the browser, but already Monday on the server.
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 23, 30) });
	const planned = new Map([
		['2026-11-30', 'Pancakes'],
		['2026-12-02', 'Breakfast/Pancakes'],
		['2026-12-04', 'Pancakes']
	]);
	const weeks = [weekWith(planned)];
	const loaded = new LoadedWeeks();
	const lastWeek = { weeks: [], error: null };
	const view = show({ currentWeeks: lastWeek }, loaded);
	expect(textLabels()).toEqual([]);
	// The week rail loads the current week after the page data.
	loaded.replace(lastWeek, { weeks, error: null });
	await waitFor(() => {
		expect(textLabels()).toEqual([
			'Planned for Monday 30 November On this week’s plan',
			'Planned for Friday 4 December On this week’s plan'
		]);
	});
	expect(screen.getByText('Mon 30').closest('[data-print-hide]')).toBeTruthy();

	await view.rerender({ data: { ...data, path: 'Waffles', currentWeeks: { weeks, error: null } } });
	expect(textLabels()).toEqual([]);
	expect(screen.queryByText(/week’s plan/v)).toBeNull();

	await view.rerender({ data: { ...data, currentWeeks: { weeks: [], error: 'The week menu cannot be read: EACCES' } } });
	expect(textLabels()).toEqual([]);
	const problem = screen.getByRole('note', { name: 'Couldn’t read this week’s plan' });
	expect(problem.textContent).toContain('The week menu cannot be read: EACCES');
});

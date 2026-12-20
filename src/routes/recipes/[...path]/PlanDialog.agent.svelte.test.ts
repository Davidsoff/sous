import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, expect, test, vi, type Mock } from 'vitest';
import PlanDialog from './PlanDialog.svelte';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

let fetch: Mock<(url: string, init: RequestInit) => Promise<Response>>;
beforeEach(() => {
	fetch = vi.fn(async () => Response.json({ ok: true }));
	vi.stubGlobal('fetch', fetch);
});
afterEach(() => {
	toast.dismiss();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

const agent = createAgent({ allow: () => true });
type Step = Parameters<typeof agent.act>[0]['steps'][number];

function entries() {
	return agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
}

function dialogText() {
	return entries()
		.find((entry) => entry.component === 'dialog')
		?.text?.at(-1);
}

async function act(...steps: Step[]) {
	const result = await agent.act({ steps });
	expect(result.ok, result.error?.message).toBe(true);
}

const PLAN: Step = { ref: 'Plan Pancakes', action: 'press', args: ['Plan meal'] };

function show(baseServings: number | null, servings: number | null) {
	render(OverlayHost);
	render(PlanDialog, { path: 'Breakfast/Pancakes', title: 'Pancakes', baseServings, servings });
}

test('an agent can plan the recipe for a day, a meal and a number of servings', async () => {
	// A fixed today, so that the default date is known.
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 3, 12) });
	show(2, 3);
	expect(entries().map((entry) => [entry.component, entry.label])).toEqual([['dialog', 'Add to plan']]);

	await act({ ref: 'Add to plan', action: 'press' });
	for (const entry of entries()) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries().map((entry) => [entry.component, entry.label, entry['value']])).toEqual([
		['dialog', 'Plan Pancakes', undefined],
		['date-picker', 'Date', '2026-12-03'],
		['select', 'Meal', 'Dinner'],
		['number-input', 'Servings to plan', 3]
	]);
	expect(entries().at(0)?.text?.slice(0, 2)).toEqual(['Plan Pancakes', 'Pick a day and a meal. It shows up on that week’s plan.']);

	await act({ ref: 'Date', action: 'clear' }, PLAN);
	expect(dialogText()).toBe('Date Meal Servings to plan Choose a date.');
	await act({ ref: 'Date', action: 'setOpen', args: [true] });
	expect(await screen.findByRole('grid')).toBeTruthy();
	await act(
		{ ref: 'Date', action: 'setValue', args: ['2026-12-24'] },
		{ ref: 'Meal', action: 'setValue', args: ['Lunch'] },
		{ ref: 'Servings to plan', action: 'increment' },
		PLAN
	);
	await vi.waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	const [url, init] = fetch.mock.calls.at(0) ?? [];
	expect(url).toBe('/api/plan');
	expect(JSON.parse(init?.body as string)).toEqual({
		action: 'add',
		date: '2026-12-24',
		label: 'Lunch',
		path: 'Breakfast/Pancakes',
		quantity: '4%servings'
	});
	expect(await screen.findByText('Planned Pancakes for 2026-12-24')).toBeTruthy();
	expect(screen.getByRole('link', { name: 'Open plan' }).getAttribute('href')).toBe('/plan');
	expect(entries().find((entry) => entry.component === 'dialog')?.label).toBe('Add to plan');

	await act({ ref: 'Add to plan', action: 'press' });
	const values = entries().map((entry): [string, unknown] => [String(entry.label), entry['value']]);
	expect(Object.fromEntries(values)).toMatchObject({ Date: '2026-12-03', Meal: 'Dinner', 'Servings to plan': 3 });
});

test('an agent plans a recipe that does not say its servings as written, and reads why a meal name does not fit', async () => {
	show(null, null);
	await act({ ref: 'Add to plan', action: 'press' });
	expect(entries().map((entry) => entry.label)).toEqual(['Plan Pancakes', 'Date', 'Meal']);

	await act({ ref: 'Meal', action: 'setValue', args: ['custom'] }, { ref: 'Meal name', action: 'setValue', args: ['Tea: late'] }, PLAN);
	expect(dialogText()).toMatch(/The meal name cannot contain @ or :\.$/v);
	expect(fetch).not.toHaveBeenCalled();

	await act({ ref: 'Meal name', action: 'setValue', args: ['Tea'] }, PLAN);
	await vi.waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	const [, init] = fetch.mock.calls.at(0) ?? [];
	expect(JSON.parse(init?.body as string)).toMatchObject({ label: 'Tea', path: 'Breakfast/Pancakes', quantity: null });
});

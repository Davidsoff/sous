import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, expect, test, vi, type Mock } from 'vitest';
import PlanDialog from './PlanDialog.svelte';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

let fetch: Mock<(url: string, init: RequestInit) => Promise<Response>>;
// A week without dinner servings, but Friday is for 6.
function weekAnswer(friday: number | null = 6, problem: string | null = null) {
	const days = ['2026-12-03', '2026-12-04'].map((date) => ({ date, dinner: { servings: date === '2026-12-04' ? friday : null } }));
	return Response.json({ days, problem });
}
beforeEach(() => {
	fetch = vi.fn(async (url: string) => (url === '/api/plan' ? Response.json({ ok: true }) : weekAnswer()));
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

function sent(): unknown {
	const [url, init] = fetch.mock.calls.at(-1) ?? [];
	expect(url).toBe('/api/plan');
	return JSON.parse(init?.body as string);
}

function servingsField() {
	const field = entries().find((entry) => entry.label === 'Servings to plan');
	return [field?.['value'], field?.['disabled'] ?? false];
}

const PLAN: Step = { ref: 'Plan Pancakes', action: 'press', args: ['Plan dish'] };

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
	expect(dialogText()).toMatch(/Choose a date\.$/v);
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
	expect(sent()).toEqual({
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
	expect(sent()).toMatchObject({ label: 'Tea', path: 'Breakfast/Pancakes', quantity: null });
});

test('an agent reads that the dinner servings of the chosen day win, and which servings a dinner without them gets', async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 4, 12) });
	show(2, 3);
	await act({ ref: 'Add to plan', action: 'press' });
	await vi.waitFor(() => {
		expect(dialogText()).toContain('Dinner on Friday is for 6 servings. Change it on the day in the plan.');
	});
	expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/plan/2026-W49']);
	expect(servingsField()).toEqual([6, true]);

	await act({ ref: 'Meal', action: 'setValue', args: ['Lunch'] });
	expect(servingsField()).toEqual([3, false]);
	expect(dialogText()).not.toContain('Friday');

	await act({ ref: 'Meal', action: 'setValue', args: ['Dinner'] }, { ref: 'Date', action: 'setValue', args: ['2026-12-03'] });
	await vi.waitFor(() => {
		expect(dialogText()).toContain('This sets dinner on Thursday to 3 servings, for each dish.');
	});
	expect(servingsField()).toEqual([3, false]);

	await act({ ref: 'Date', action: 'setValue', args: ['2026-12-04'] });
	await vi.waitFor(() => {
		expect(servingsField()).toEqual([6, true]);
	});
	await act(PLAN);
	expect(sent()).toMatchObject({ date: '2026-12-04', label: 'Dinner', quantity: '6%servings' });
});

test('an agent reads the dinner servings of the chosen date only, and why Sous cannot read them', async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 4, 12) });
	const friday = Promise.withResolvers<Response>();
	const thursday = Promise.withResolvers<Response>();
	fetch.mockReturnValueOnce(friday.promise).mockReturnValueOnce(thursday.promise);
	show(2, 3);
	await act({ ref: 'Add to plan', action: 'press' }, { ref: 'Date', action: 'setValue', args: ['2026-12-03'] });
	friday.resolve(weekAnswer());
	// Enough time for the dialog to read the late answer.
	await new Promise((resolve) => setTimeout(resolve, 20));
	expect(servingsField()).toEqual([3, true]);
	expect(dialogText()).toContain('Sous looks up the dinner servings on Thursday…');

	thursday.resolve(Response.json({ message: 'The disk is full' }, { status: 500 }));
	const alert = await screen.findByRole('alert', { name: 'Couldn’t read the dinner servings on Thursday' });
	expect(alert.textContent).toContain('The disk is full');
	expect(dialogText()).toContain('If dinner on Thursday already has a number of servings, Sous uses that number.');
	expect(servingsField()).toEqual([3, false]);

	fetch.mockResolvedValueOnce(weekAnswer(null, 'The front matter cannot be read'));
	await act({ ref: 'Date', action: 'setValue', args: ['2026-12-04'] });
	expect(await screen.findByText('The front matter cannot be read')).toBeTruthy();
});

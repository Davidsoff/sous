import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, expect, test, vi, type Mock } from 'vitest';
import AddMealDialog from './AddMealDialog.svelte';
import type { PlanRecipe } from '../ui/plan';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

const recipes: PlanRecipe[] = [
	{ path: 'Soup', title: 'Tomato soup', folder: '', image: null, servings: 4, tags: ['vegetarian'], ingredients: ['tomato'] },
	{ path: 'Bread', title: 'Bread', folder: '', image: null, servings: null, tags: [], ingredients: ['flour'] }
];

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
type Step = Parameters<typeof agent.act>[0]['steps'][number];

function entries() {
	return agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
}

function entry(label: string) {
	return entries().find((each) => each.label === label);
}

function dialogText() {
	return entries()
		.find((each) => each.component === 'dialog')
		?.text?.at(-1);
}

async function act(...steps: Step[]) {
	const result = await agent.act({ steps });
	expect(result.ok, result.error?.message).toBe(true);
}

const ADD: Step = { ref: 'Add a dish on Tuesday', action: 'press', args: ['Add to plan'] };
const OPEN: Step = { ref: 'Add dish on Tuesday', action: 'press' };

function show(list: PlanRecipe[], dinnerServings?: number) {
	render(OverlayHost);
	const props = { date: '2026-12-01', dayName: 'Tuesday', recipes: list, labels: ['Breakfast', 'Lunch', 'Dinner'] };
	return render(AddMealDialog, dinnerServings === undefined ? props : { ...props, dinnerServings });
}

function sent(): unknown {
	const [url, init] = fetch.mock.calls.at(-1) ?? [];
	expect(url).toBe('/api/plan');
	return JSON.parse(init?.body as string);
}

test("an agent can plan a recipe on the day's dinner servings, or on its own servings for another meal", async () => {
	show(recipes, 6);
	expect(entries().map((each) => [each.component, each.label])).toEqual([['dialog', 'Add dish on Tuesday']]);
	await act(OPEN);
	for (const each of entries()) expect(each.label, `${each.component} ${each.ref} has no name`).toBeTruthy();
	expect(entries().map((each) => [each.component, each.label, each['value']])).toEqual([
		['dialog', 'Add a dish on Tuesday', undefined],
		['segmented-control', 'What to add', 'recipe'],
		['combobox', 'Recipe', null],
		['number-input', 'Servings to cook', null],
		['select', 'Meal', 'Dinner']
	]);
	expect(entries().at(0)?.text?.slice(0, 2)).toEqual(['Add a dish on Tuesday', 'Tuesday 1 Dec']);
	expect(entry('Servings to cook')?.['disabled']).toBe(true);

	expect(entry('Recipe')?.items).toEqual([
		{ value: 'Bread', label: 'Bread' },
		{ value: 'Soup', label: 'Tomato soup' }
	]);
	await act({ ref: 'Recipe', action: 'setQuery', args: ['tomato'] }, { ref: 'Recipe', action: 'setOpen', args: [true] });
	expect(entry('Recipe')?.items).toEqual([{ value: 'Soup', label: 'Tomato soup' }]);
	expect(screen.getAllByRole('option').map((option) => option.textContent.trim())).toEqual(['Tomato soup']);
	await act({ ref: 'Recipe', action: 'setValue', args: ['Soup'] });
	expect([entry('Servings to cook')?.['value'], entry('Servings to cook')?.['disabled']]).toEqual([6, true]);
	expect(dialogText()).toContain('Dinner on Tuesday is for 6 servings. Change it on the day in the plan.');

	await act({ ref: 'Meal', action: 'setValue', args: ['Lunch'] });
	expect([entry('Servings to cook')?.['value'], entry('Servings to cook')?.['disabled']]).toEqual([4, undefined]);
	expect(dialogText()).not.toContain('Dinner on Tuesday is for');
	await act({ ref: 'Servings to cook', action: 'increment' }, { ref: 'Meal', action: 'setValue', args: ['Dinner'] });
	expect(entry('Servings to cook')?.['value']).toBe(6);
	await act({ ref: 'Meal', action: 'setValue', args: ['Lunch'] });
	expect(entry('Servings to cook')?.['value']).toBe(5);
	await act(ADD);
	expect(await screen.findByText('Planned Tomato soup on Tuesday')).toBeTruthy();
	expect(kit.refresh).toHaveBeenCalled();
	expect(sent()).toEqual({ action: 'add', date: '2026-12-01', label: 'Lunch', path: 'Soup', quantity: '5%servings' });

	await act(OPEN);
	expect(entry('Recipe')?.items).toHaveLength(2);
	expect(Object.fromEntries(entries().map((each) => [each.label, each['value']]))).toMatchObject({
		Recipe: null,
		'Servings to cook': null,
		Meal: 'Dinner'
	});
	await act({ ref: 'Recipe', action: 'setValue', args: ['Soup'] }, ADD);
	expect(sent()).toEqual({ action: 'add', date: '2026-12-01', label: 'Dinner', path: 'Soup', quantity: '6%servings' });
});

test('an agent reads that other servings change the whole dinner of a day without dinner servings', async () => {
	show(recipes);
	await act(OPEN, { ref: 'Recipe', action: 'setValue', args: ['Soup'] });
	expect(dialogText()).not.toContain('This sets dinner');
	await act({ ref: 'Servings to cook', action: 'setValue', args: [6] });
	expect(dialogText()).toContain('This sets dinner on Tuesday to 6 servings, for each dish.');
	await act({ ref: 'Meal', action: 'setValue', args: ['Lunch'] });
	expect(dialogText()).not.toContain('This sets dinner');
	await act({ ref: 'Meal', action: 'setValue', args: ['Dinner'] }, ADD);
	expect(sent()).toMatchObject({ label: 'Dinner', path: 'Soup', quantity: '6%servings' });
});

test('an agent plans a recipe without servings as written, and a recipe that left the list while the dialog was open', async () => {
	const view = show(recipes);
	await act(OPEN, { ref: 'Recipe', action: 'setValue', args: ['Bread'] });
	expect(dialogText()).toContain("This recipe doesn't say how many it serves, so it's planned as written.");
	expect(entry('Servings to cook')?.['disabled']).toBe(true);
	await act(ADD);
	expect(sent()).toMatchObject({ path: 'Bread', quantity: null });

	await act(OPEN, { ref: 'Recipe', action: 'setValue', args: ['Soup'] });
	expect(entry('Servings to cook')?.['value']).toBe(4);
	await act({ ref: 'Recipe', action: 'clear' });
	expect(entry('Servings to cook')?.['value']).toBeNull();
	await act({ ref: 'Recipe', action: 'setValue', args: ['Soup'] });
	await view.rerender({ recipes: recipes.slice(1) });
	await act(ADD);
	expect(await screen.findByText('Planned The recipe on Tuesday')).toBeTruthy();
	expect(sent()).toMatchObject({ path: 'Soup', quantity: null });
});

test('an agent reads what is missing, and plans a dish', async () => {
	show(recipes);
	await act(OPEN, ADD);
	expect(dialogText()).toMatch(/Choose a recipe to add\.$/v);
	await act({ ref: 'What to add', action: 'setValue', args: ['item'] }, ADD);
	expect(dialogText()).toMatch(/Write what to add, like Leftovers\.$/v);
	await act({ ref: 'What to add', action: 'setValue', args: ['recipe'] });
	expect(entry('Recipe')).toBeTruthy();
	await act(
		{ ref: 'What to add', action: 'setValue', args: ['item'] },
		{ ref: 'Dish or note', action: 'setValue', args: [' Leftovers '] },
		ADD
	);
	expect(await screen.findByText('Planned Leftovers on Tuesday')).toBeTruthy();
	expect(fetch).toHaveBeenCalledTimes(1);
	expect(sent()).toMatchObject({ action: 'add', label: 'Dinner', name: 'Leftovers' });
});

test('an agent starts with a dish when there are no recipes, and reads why a meal name does not fit', async () => {
	show([]);
	await act(OPEN);
	expect(entry('What to add')?.['value']).toBe('item');
	expect(screen.getByRole('radio', { name: 'A recipe' }).hasAttribute('disabled')).toBe(true);
	expect(entry('Recipe')).toBeUndefined();
	await act(
		{ ref: 'Dish or note', action: 'setValue', args: ['Leftovers'] },
		{ ref: 'Meal', action: 'setValue', args: ['custom'] },
		{ ref: 'Meal name', action: 'setValue', args: ['Tea @ home'] },
		ADD
	);
	expect(dialogText()).toMatch(/The meal name cannot contain @ or :\.$/v);
	expect(fetch).not.toHaveBeenCalled();
});

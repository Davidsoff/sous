import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { toast } from '@ui-sdk/svelte/toast';
import AddMealDialog from './AddMealDialog.svelte';
import type { PlanRecipe } from '../ui/plan';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

const recipes: PlanRecipe[] = [
	{ path: 'Soup', title: 'Tomato soup', folder: '', image: null, servings: 4, tags: ['vegetarian'], ingredients: ['tomato'] },
	{ path: 'Bread', title: 'Bread', folder: '', image: null, servings: null, tags: [], ingredients: ['flour'] }
];

let fetch: ReturnType<typeof vi.fn>;
beforeEach(() => {
	fetch = vi.fn(async () => Response.json({ ok: true }));
	vi.stubGlobal('fetch', fetch);
});
afterEach(() => {
	toast.dismiss();
	vi.unstubAllGlobals();
});

async function open(list = recipes, dinnerServings: number | null = null) {
	const user = userEvent.setup();
	render(AddMealDialog, {
		date: '2026-12-01',
		dayName: 'Tuesday',
		dinnerServings,
		recipes: list,
		labels: ['Breakfast', 'Lunch', 'Dinner']
	});
	await user.click(screen.getByRole('button', { name: 'Add meal on Tuesday' }));
	return { user, dialog: await screen.findByRole('dialog', { name: 'Add a meal on Tuesday' }) };
}

test('finds a recipe by ingredient and starts from its servings', async () => {
	const { user, dialog } = await open();
	expect(within(dialog).getByText('Tuesday 1 Dec')).toBeTruthy();
	const servings = within(dialog).getByRole<HTMLInputElement>('textbox', { name: 'Servings to cook' });
	expect(servings.disabled).toBe(true);

	await user.type(within(dialog).getByRole('combobox', { name: 'Recipe' }), 'tomato');
	await user.click(await screen.findByRole('option', { name: 'Tomato soup' }));
	await waitFor(() => {
		expect(servings.value).toBe('4');
	});
	expect(servings.disabled).toBe(false);
	await user.click(within(dialog).getByRole('button', { name: 'Add to plan' }));
	await waitFor(() => {
		expect(kit.refresh).toHaveBeenCalled();
	});
	const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
	expect(url).toBe('/api/plan');
	expect(JSON.parse(init.body as string)).toEqual({
		action: 'add',
		date: '2026-12-01',
		label: 'Dinner',
		path: 'Soup',
		quantity: '4%servings'
	});
});

test('plans a recipe without servings as written', async () => {
	const { user, dialog } = await open();
	await user.type(within(dialog).getByRole('combobox', { name: 'Recipe' }), 'Bread');
	await user.click(await screen.findByRole('option', { name: 'Bread' }));
	expect(await within(dialog).findByText("This recipe doesn't say how many it serves, so it's planned as written.")).toBeTruthy();
	expect(within(dialog).getByRole<HTMLInputElement>('textbox', { name: 'Servings to cook' }).disabled).toBe(true);
	await user.click(within(dialog).getByRole('button', { name: 'Add to plan' }));
	await waitFor(() => {
		expect(fetch).toHaveBeenCalled();
	});
	const [, init] = fetch.mock.calls[0] as [string, RequestInit];
	expect(JSON.parse(init.body as string)).toMatchObject({ path: 'Bread', quantity: null });
});

test('starts with free text when there are no recipes', async () => {
	const { dialog } = await open([]);
	expect(within(dialog).getByRole('radio', { name: 'A recipe' }).hasAttribute('disabled')).toBe(true);
	expect(within(dialog).getByRole('radio', { name: 'Something else' }).getAttribute('aria-checked')).toBe('true');
	expect(within(dialog).getByRole('textbox', { name: 'Dish or note' })).toBeTruthy();
	expect(within(dialog).queryByRole('combobox', { name: 'Recipe' })).toBeNull();
});

test("uses the day's dinner servings for a dinner, and the recipe's for other meals", async () => {
	const { user, dialog } = await open(recipes, 6);
	await user.type(within(dialog).getByRole('combobox', { name: 'Recipe' }), 'tomato');
	await user.click(await screen.findByRole('option', { name: 'Tomato soup' }));
	const servings = within(dialog).getByRole<HTMLInputElement>('textbox', { name: 'Servings to cook' });
	await waitFor(() => {
		expect(servings.value).toBe('6');
	});
	expect(servings.disabled).toBe(true);
	expect(within(dialog).getByText('Dinner on Tuesday is for 6 servings. Change it on the day.')).toBeTruthy();

	await user.click(within(dialog).getByRole('combobox', { name: 'Meal' }));
	await user.click(await screen.findByRole('option', { name: 'Lunch' }));
	await waitFor(() => {
		expect(servings.value).toBe('4');
	});
	expect(servings.disabled).toBe(false);
	expect(within(dialog).queryByText(/Dinner on Tuesday is for/v)).toBeNull();

	await user.click(within(dialog).getByRole('combobox', { name: 'Meal' }));
	await user.click(await screen.findByRole('option', { name: 'Dinner' }));
	await waitFor(() => {
		expect(servings.value).toBe('6');
	});
	await user.click(within(dialog).getByRole('button', { name: 'Add to plan' }));
	await waitFor(() => {
		expect(fetch).toHaveBeenCalled();
	});
	const [, init] = fetch.mock.calls[0] as [string, RequestInit];
	expect(JSON.parse(init.body as string)).toEqual({
		action: 'add',
		date: '2026-12-01',
		label: 'Dinner',
		path: 'Soup',
		quantity: '6%servings'
	});
});

test('refuses a meal name the menu file cannot keep, before it calls the server', async () => {
	const { user, dialog } = await open([]);
	await user.type(within(dialog).getByRole('textbox', { name: 'Dish or note' }), 'Leftovers');
	await user.click(within(dialog).getByRole('combobox', { name: 'Meal' }));
	await user.click(await screen.findByRole('option', { name: 'Something else…' }));
	await user.type(await within(dialog).findByRole('textbox', { name: 'Meal name' }), 'Tea @ home');
	await user.click(within(dialog).getByRole('button', { name: 'Add to plan' }));
	await waitFor(() => {
		expect(within(dialog).getByRole('alert').textContent).toBe('The meal name cannot contain @ or :.');
	});
	expect(fetch).not.toHaveBeenCalled();
});

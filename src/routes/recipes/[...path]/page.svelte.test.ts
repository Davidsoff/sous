import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import Page from './+page.svelte';
import type { PageProps } from './$types';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

const text = `---
title: Pancakes
description: Fluffy and quick.
servings: 2
---
Whisk @flour{200%g} with @milk{250%ml}.

Fry for ~{3%minutes}.
`;

function pageData(source = text, servings: number | null = null): PageProps['data'] {
	const parsed = parseRecipe(source);
	return {
		user: { name: 'Ada', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: false, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
		path: 'Breakfast/Pancakes',
		text: source,
		parsed,
		summary: {
			path: 'Breakfast/Pancakes',
			name: 'Pancakes',
			folder: 'Breakfast',
			title: parsed.meta.title ?? 'Pancakes',
			description: parsed.meta.description,
			tags: [],
			image: null,
			servings: parsed.meta.servings,
			totalTime: null,
			course: null,
			cuisine: null,
			ingredients: [],
			hasErrors: false
		},
		servings
	};
}

function show(data = pageData()) {
	render(OverlayHost);
	return render(Page, { data, params: { path: data.path }, form: undefined });
}

function ingredients() {
	return within(screen.getByRole('region', { name: 'Ingredients' }))
		.getAllByRole('listitem')
		.map((li) => li.textContent.replaceAll(/\s+/gv, ' ').trim());
}

async function openMenuItem(user: ReturnType<typeof userEvent.setup>, name: string) {
	await user.click(screen.getByRole('button', { name: 'More actions' }));
	await user.click(await screen.findByRole('menuitem', { name }));
}

let fetch: Mock<(url: string, init?: RequestInit) => Promise<Response>>;
beforeEach(() => {
	localStorage.clear();
	fetch = vi.fn(async () => Response.json({}));
	vi.stubGlobal('fetch', fetch);
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	toast.dismiss();
});

describe('recipe page', () => {
	it('shows the recipe scaled to the servings in the link, keeps a chosen servings on a refresh, and starts again on another recipe, which can have no servings', async () => {
		const user = userEvent.setup();
		const { rerender } = show(pageData(text, 3));
		expect(screen.getByRole('heading', { level: 1, name: 'Pancakes' })).toBeTruthy();
		expect(screen.getByText('Fluffy and quick.')).toBeTruthy();
		expect(document.querySelector('[data-timer]')?.textContent).toBe('3 min');
		expect(screen.getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe('/edit/Breakfast/Pancakes');
		expect(ingredients()).toEqual(['300 g flour', '375 ml milk']);

		await user.click(screen.getByRole('button', { name: 'More servings' }));
		await waitFor(() => {
			expect(ingredients()).toEqual(['400 g flour', '500 ml milk']);
		});
		expect(document.querySelector('.step')?.textContent).toContain('flour (400 g)');
		expect(screen.getByRole('link', { name: 'Cook' }).getAttribute('href')).toBe('/cook/Breakfast/Pancakes?servings=4');
		await user.click(screen.getByRole('radio', { name: 'Imperial' }));
		await waitFor(() => {
			expect(ingredients()[1]).toMatch(/cup/v);
		});
		await user.click(screen.getByRole('radio', { name: 'Original' }));

		await rerender({ data: pageData(text, 3) });
		expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings' }).value).toBe('4');
		expect(ingredients()).toEqual(['400 g flour', '500 ml milk']);

		await rerender({ data: { ...pageData(), path: 'Breakfast/Waffles' } });
		expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings' }).value).toBe('2');
		expect(ingredients()).toEqual(['200 g flour', '250 ml milk']);

		await rerender({ data: pageData('Whisk @flour{200%g}.') });
		expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Servings' }).disabled).toBe(true);
		expect(screen.getByText('This recipe doesn’t say how many it serves, so it can’t be scaled.')).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Cook' }).getAttribute('href')).toBe('/cook/Breakfast/Pancakes');
		await user.click(screen.getByRole('button', { name: 'Add to plan' }));
		const dialog = await screen.findByRole('dialog', { name: 'Plan Pancakes' });
		expect(within(dialog).queryByRole('textbox', { name: 'Servings to plan' })).toBeNull();
	});
	it('plans the recipe for a day and meal', async () => {
		const user = userEvent.setup();
		show(pageData(text, 3));
		await user.click(screen.getByRole('button', { name: 'Add to plan' }));
		const dialog = await screen.findByRole('dialog', { name: 'Plan Pancakes' });
		expect(within(dialog).getByRole<HTMLInputElement>('textbox', { name: 'Servings to plan' }).value).toBe('3');
		await user.click(within(dialog).getByRole('button', { name: 'More servings' }));
		await user.click(within(dialog).getByRole('combobox', { name: 'Meal' }));
		await user.click(await screen.findByRole('option', { name: 'Lunch' }));
		const date = within(dialog).getByRole('textbox', { name: 'Date' });
		await user.clear(date);
		await user.click(within(dialog).getByRole('button', { name: 'Plan meal' }));
		const missing = await within(dialog).findByRole('alert');
		expect(missing.textContent).toBe('Choose a date.');
		await user.click(within(dialog).getByRole('button', { name: 'Choose a date' }));
		expect(await screen.findByRole('grid')).toBeTruthy();
		await user.keyboard('{Escape}');
		await user.type(date, '2026-12-24{Enter}');
		await user.click(within(dialog).getByRole('button', { name: 'Plan meal' }));
		await waitFor(() => {
			expect(kit.refresh).toHaveBeenCalled();
		});
		const [url, init] = fetch.mock.calls[0];
		expect(url).toBe('/api/plan');
		expect(JSON.parse(init?.body as string)).toEqual({
			action: 'add',
			date: '2026-12-24',
			label: 'Lunch',
			path: 'Breakfast/Pancakes',
			quantity: '4%servings'
		});
		expect(await screen.findByText('Planned Pancakes for 2026-12-24')).toBeTruthy();
		await waitFor(() => {
			expect(screen.queryByRole('dialog', { name: 'Plan Pancakes' })).toBeNull();
		});
	});

	it('checks a custom meal name like the planner does', async () => {
		const user = userEvent.setup();
		show();
		await user.click(screen.getByRole('button', { name: 'Add to plan' }));
		const dialog = await screen.findByRole('dialog', { name: 'Plan Pancakes' });
		await user.click(within(dialog).getByRole('combobox', { name: 'Meal' }));
		await user.click(await screen.findByRole('option', { name: 'Something else…' }));
		await user.type(within(dialog).getByRole('textbox', { name: 'Meal name' }), 'Tea: late');
		await user.click(within(dialog).getByRole('button', { name: 'Plan meal' }));
		const alert = await within(dialog).findByRole('alert');
		expect(alert.textContent).toBe('The meal name cannot contain @ or :.');
		expect(fetch).not.toHaveBeenCalled();
		expect(screen.getByRole('dialog', { name: 'Plan Pancakes' })).toBeTruthy();
	});

	it('shares through the share sheet', async () => {
		const user = userEvent.setup();
		const share = vi.fn(async () => {});
		vi.stubGlobal('navigator', { share });
		show();
		await openMenuItem(user, 'Share');
		await waitFor(() => {
			expect(share).toHaveBeenCalledWith({ title: 'Pancakes', url: location.href });
		});
	});

	it('copies the link and the Cooklang without a share sheet', async () => {
		const user = userEvent.setup();
		const writeText = vi.fn(async () => {});
		vi.stubGlobal('navigator', { clipboard: { writeText } });
		show();
		await openMenuItem(user, 'Share');
		expect(await screen.findByText('Link copied')).toBeTruthy();
		expect(writeText).toHaveBeenCalledWith(location.href);
		await openMenuItem(user, 'Copy Cooklang');
		expect(await screen.findByText('Cooklang copied')).toBeTruthy();
		expect(writeText).toHaveBeenLastCalledWith(text);
	});

	it('says when copying fails', async () => {
		const user = userEvent.setup();
		vi.stubGlobal('navigator', {});
		show();
		await openMenuItem(user, 'Copy Cooklang');
		expect(await screen.findByText('Couldn’t copy the recipe')).toBeTruthy();
		await openMenuItem(user, 'Share');
		expect(await screen.findByText('Couldn’t share the recipe')).toBeTruthy();
	});

	it('prints and links to the history', async () => {
		const user = userEvent.setup();
		const print = vi.fn();
		vi.stubGlobal('print', print);
		show();
		await openMenuItem(user, 'Print');
		expect(print).toHaveBeenCalled();
		await user.click(screen.getByRole('button', { name: 'More actions' }));
		const history = await screen.findByRole('menuitem', { name: 'History' });
		expect(history.getAttribute('href')).toBe('/history/Breakfast/Pancakes');
	});
});

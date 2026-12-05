import { fireEvent, render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecipeSummary } from '#lib/cooklang/types.ts';
import Page from './+page.svelte';
import type { PageProps } from './$types';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async (_href: string, _options?: object) => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

const nav = $state({ url: new URL('http://localhost/') });
vi.mock('$app/state', () => ({
	get page() {
		return nav;
	}
}));

function recipe(path: string, extra: Partial<RecipeSummary> = {}): RecipeSummary {
	const name = path.split('/').pop() as string;
	return {
		path,
		name,
		folder: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '',
		title: name,
		description: null,
		tags: [],
		image: null,
		servings: null,
		totalTime: null,
		course: null,
		cuisine: null,
		ingredients: [],
		hasErrors: false,
		...extra
	};
}

const recipes = [
	recipe('Mains/Pasta/Carbonara', { totalTime: 25, tags: ['quick', 'Italian'], ingredients: ['spaghetti', 'eggs', 'pecorino'] }),
	recipe('Mains/Stew', { title: 'Beef stew', totalTime: 180, tags: ['winter'], ingredients: ['beef', 'carrots'] }),
	recipe('Soups/Gazpacho', { cuisine: 'Spanish', totalTime: 15, tags: ['quick', 'vegan'], hasErrors: true }),
	recipe('Crème brûlée', { tags: ['dessert'] })
];

function pageData(overrides: Partial<PageProps['data']> = {}): PageProps['data'] {
	return {
		user: { name: 'Ada Lovelace', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: true, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
		recipes,
		folders: ['Mains', 'Mains/Pasta', 'Soups'],
		...overrides
	} as PageProps['data'];
}

function shownTitles() {
	return screen.queryAllByRole('article').map((card) => within(card).getByRole('heading', { level: 2 }).textContent?.trim());
}

async function choose(label: string, option: string) {
	const user = userEvent.setup();
	await user.click(screen.getByRole('combobox', { name: label }));
	await user.click(screen.getByRole('option', { name: option }));
}

beforeEach(() => {
	nav.url = new URL('http://localhost/');
	kit.navigate.mockClear();
	kit.navigate.mockImplementation(async (href: string) => {
		nav.url = new URL(href, 'http://localhost');
	});
});
afterEach(() => vi.unstubAllGlobals());

describe('recipe library', () => {
	it('lists every recipe by title with a count', () => {
		render(Page, { data: pageData(), params: {}, form: undefined } as unknown as PageProps);
		expect(screen.getByRole('heading', { level: 1, name: 'Recipes' })).toBeTruthy();
		expect(shownTitles()).toEqual(['Beef stew', 'Carbonara', 'Crème brûlée', 'Gazpacho']);
		expect(screen.getByText('4 recipes')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
		expect(screen.getByRole('link', { name: 'Carbonara' }).getAttribute('href')).toBe('/recipes/Mains/Pasta/Carbonara');
		expect(screen.getByRole('link', { name: 'Crème brûlée' }).getAttribute('href')).toBe('/recipes/Cr%C3%A8me%20br%C3%BBl%C3%A9e');
	});

	it('searches accent-insensitively as you type, replacing the history entry', async () => {
		render(Page, { data: pageData(), params: {}, form: undefined } as unknown as PageProps);
		const search = screen.getByRole('searchbox', { name: 'Search recipes' });
		await fireEvent.input(search, { target: { value: 'creme' } });
		expect(shownTitles()).toEqual(['Crème brûlée']);
		expect(screen.getByText('1 of 4 recipes')).toBeTruthy();
		expect(kit.navigate).toHaveBeenLastCalledWith('/?q=creme', { replace: true, reset: false });

		await fireEvent.input(search, { target: { value: 'eggs' } });
		expect(shownTitles()).toEqual(['Carbonara']);
		expect(kit.navigate).toHaveBeenLastCalledWith('/?q=eggs', { replace: true, reset: false });
	});

	it('does not navigate when the search only gains spaces', async () => {
		nav.url = new URL('http://localhost/?q=stew');
		render(Page, { data: pageData(), params: {}, form: undefined } as unknown as PageProps);
		await fireEvent.input(screen.getByRole('searchbox', { name: 'Search recipes' }), { target: { value: 'stew ' } });
		expect(kit.navigate).not.toHaveBeenCalled();
	});

	it('filters by folder, including subfolders, with nested folders shown as paths', async () => {
		render(Page, { data: pageData(), params: {}, form: undefined } as unknown as PageProps);
		await choose('Folder', 'Mains');
		expect(shownTitles()).toEqual(['Beef stew', 'Carbonara']);
		expect(kit.navigate).toHaveBeenLastCalledWith('/?folder=Mains', { replace: false, reset: false });
		await choose('Folder', 'Mains / Pasta');
		expect(shownTitles()).toEqual(['Carbonara']);
		await choose('Folder', 'All folders');
		expect(shownTitles()).toHaveLength(4);
		expect(kit.navigate).toHaveBeenLastCalledWith('/', { replace: false, reset: false });
	});

	it('filters by tag and sorts by total time or folder', async () => {
		render(Page, { data: pageData(), params: {}, form: undefined } as unknown as PageProps);
		await choose('Tag', 'quick');
		expect(shownTitles()).toEqual(['Carbonara', 'Gazpacho']);
		await choose('Sort by', 'Total time');
		expect(shownTitles()).toEqual(['Gazpacho', 'Carbonara']);
		expect(kit.navigate).toHaveBeenLastCalledWith('/?tag=quick&sort=time', { replace: false, reset: false });
		await choose('Sort by', 'Folder');
		expect(shownTitles()).toEqual(['Carbonara', 'Gazpacho']);
	});

	it('restores the filters from the URL, as after a reload', () => {
		nav.url = new URL('http://localhost/?q=spanish&folder=Soups&tag=vegan&sort=time');
		render(Page, { data: pageData(), params: {}, form: undefined } as unknown as PageProps);
		expect((screen.getByRole('searchbox', { name: 'Search recipes' }) as HTMLInputElement).value).toBe('spanish');
		expect(screen.getByRole('combobox', { name: 'Folder' }).textContent).toContain('Soups');
		expect(screen.getByRole('combobox', { name: 'Tag' }).textContent).toContain('vegan');
		expect(screen.getByRole('combobox', { name: 'Sort by' }).textContent).toContain('Total time');
		expect(shownTitles()).toEqual(['Gazpacho']);
		expect(kit.navigate).not.toHaveBeenCalled();
	});

	it('follows the URL when it changes from outside, like going back', () => {
		render(Page, { data: pageData(), params: {}, form: undefined } as unknown as PageProps);
		nav.url = new URL('http://localhost/?tag=winter');
		flushSync();
		expect(shownTitles()).toEqual(['Beef stew']);
		expect(screen.getByRole('combobox', { name: 'Tag' }).textContent).toContain('winter');
		nav.url = new URL('http://localhost/');
		flushSync();
		expect(shownTitles()).toHaveLength(4);
	});

	it('keeps a folder from an old link choosable and shows no matches with a way out', async () => {
		nav.url = new URL('http://localhost/?folder=Gone&q=x');
		render(Page, { data: pageData(), params: {}, form: undefined } as unknown as PageProps);
		expect(screen.getByRole('combobox', { name: 'Folder' }).textContent).toContain('Gone');
		expect(screen.getByRole('heading', { level: 2, name: 'No recipes match' })).toBeTruthy();
		expect(screen.getByText('0 of 4 recipes')).toBeTruthy();
		expect(screen.getAllByRole('button', { name: 'Clear filters' })).toHaveLength(1);

		await userEvent.setup().click(screen.getByRole('button', { name: 'Clear filters' }));
		expect(shownTitles()).toHaveLength(4);
		expect((screen.getByRole('searchbox', { name: 'Search recipes' }) as HTMLInputElement).value).toBe('');
		expect(kit.navigate).toHaveBeenLastCalledWith('/', { replace: false, reset: false });
	});

	it('clears the filters but keeps the sort order', async () => {
		nav.url = new URL('http://localhost/?tag=quick&sort=time');
		render(Page, { data: pageData(), params: {}, form: undefined } as unknown as PageProps);
		await userEvent.setup().click(screen.getByRole('button', { name: 'Clear filters' }));
		expect(shownTitles()).toEqual(['Gazpacho', 'Carbonara', 'Beef stew', 'Crème brûlée']);
		expect(kit.navigate).toHaveBeenLastCalledWith('/?sort=time', { replace: false, reset: false });
		expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
	});

	it('leaves out the folder and tag filters when there is nothing to choose', () => {
		render(Page, { data: pageData({ recipes: [recipe('Toast')], folders: [] }), params: {}, form: undefined } as unknown as PageProps);
		expect(screen.queryByRole('combobox', { name: 'Folder' })).toBeNull();
		expect(screen.queryByRole('combobox', { name: 'Tag' })).toBeNull();
		expect(screen.getByRole('combobox', { name: 'Sort by' })).toBeTruthy();
		expect(screen.getByText('1 recipe')).toBeTruthy();
	});

	it('invites writing or importing a first recipe when the library is empty', () => {
		render(Page, { data: pageData({ recipes: [], folders: [] }), params: {}, form: undefined } as unknown as PageProps);
		expect(screen.getByRole('heading', { level: 2, name: 'No recipes yet' })).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Write a recipe' }).getAttribute('href')).toBe('/new');
		expect(screen.getByRole('link', { name: 'Import a recipe' }).getAttribute('href')).toBe('/import');
		expect(screen.queryByRole('searchbox')).toBeNull();
	});
});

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
vi.mock('$app/state', () => {
	return {
		get page() {
			return nav;
		}
	};
});

function recipe(path: string, extra: Partial<RecipeSummary> = {}): RecipeSummary {
	const name = path.split('/').pop()!;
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
		currentWeeks: { weeks: [], error: null },
		today: '2026-12-24',
		recipes,
		folders: ['Mains', 'Mains/Pasta', 'Soups'],
		currentWeeks: { weeks: [], error: null },
		today: '2026-12-24',
		...overrides
	};
}

function shownTitles() {
	return screen.queryAllByRole('listitem').map((item) => within(item).getByRole('link').textContent);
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
	it('keeps the search and the URL in step, replacing the history entry as you type, and follows back and forward after a search', async () => {
		nav.url = new URL('http://localhost/?q=stew');
		render(Page, { data: pageData(), params: {}, form: undefined });
		const search = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search recipes' });
		expect(search.value).toBe('stew');

		nav.url = new URL('http://localhost/?tag=dessert');
		flushSync();
		expect(search.value).toBe('');
		expect(screen.getByRole('combobox', { name: 'Tag' }).textContent).toContain('dessert');

		await fireEvent.input(search, { target: { value: ' ' } });
		expect(kit.navigate).not.toHaveBeenCalled();
		await fireEvent.input(search, { target: { value: 'creme' } });
		expect(shownTitles()).toEqual(['Crème brûlée']);
		expect(kit.navigate).toHaveBeenLastCalledWith('/?q=creme&tag=dessert', { replace: true, reset: false });

		// Back or forward after the search.
		nav.url = new URL('http://localhost/?tag=winter');
		flushSync();
		expect(search.value).toBe('');
		expect(shownTitles()).toEqual(['Beef stew']);
	});

	it('filters by folder, with subfolders and nested folders shown as paths, and by tag', async () => {
		render(Page, { data: pageData(), params: {}, form: undefined });
		await choose('Folder', 'Mains');
		expect(shownTitles()).toEqual(['Beef stew', 'Carbonara']);
		expect(kit.navigate).toHaveBeenLastCalledWith('/?folder=Mains', { replace: false, reset: false });
		await choose('Folder', 'Mains / Pasta');
		expect(shownTitles()).toEqual(['Carbonara']);
		await choose('Folder', 'All folders');
		expect(shownTitles()).toHaveLength(4);
		expect(kit.navigate).toHaveBeenLastCalledWith('/', { replace: false, reset: false });
		await choose('Tag', 'quick');
		expect(shownTitles()).toEqual(['Carbonara', 'Gazpacho']);
		await choose('Tag', 'All tags');
		expect(shownTitles()).toHaveLength(4);
		expect(kit.navigate).toHaveBeenLastCalledWith('/', { replace: false, reset: false });
	});

	it('leaves out the folder and tag filters when there is nothing to choose', () => {
		render(Page, { data: pageData({ recipes: [recipe('Toast')], folders: [] }), params: {}, form: undefined });
		expect(screen.queryByRole('combobox', { name: 'Folder' })).toBeNull();
		expect(screen.queryByRole('combobox', { name: 'Tag' })).toBeNull();
		expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
		expect(shownTitles()).toEqual(['Toast']);
		expect(screen.getByRole('combobox', { name: 'Sort by' })).toBeTruthy();
		expect(screen.getByText('1 recipe')).toBeTruthy();
	});
});

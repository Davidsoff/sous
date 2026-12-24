import { render, screen, waitFor, within } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { RecipeSummary } from '#lib/cooklang/types.ts';
import Page from './+page.svelte';
import type { PageProps } from './$types';
import { recordFollowedLinks } from '../test/follow';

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

const followed = recordFollowedLinks();
beforeEach(() => {
	nav.url = new URL('http://localhost/');
	kit.navigate.mockImplementation(async (href: string) => {
		nav.url = new URL(href, 'http://localhost');
	});
});
afterEach(() => {
	vi.useRealTimers();
});

function recipe(path: string, title: string, extra: Partial<RecipeSummary> = {}): RecipeSummary {
	const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
	return {
		path,
		name: title,
		folder,
		title,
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

function pageData(recipes: RecipeSummary[], folders: string[], extra: Partial<PageProps['data']> = {}): PageProps['data'] {
	return {
		user: { name: 'Ada Lovelace', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: true, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
		currentWeeks: { weeks: [], error: null },
		today: '2026-12-24',
		recipes,
		folders,
		currentWeeks: { weeks: [], error: null },
		today: '2026-12-24',
		...extra
	};
}

const library = [
	recipe('Mains/Pasta/Carbonara', 'Carbonara', { totalTime: 25, tags: ['quick'], ingredients: ['eggs'] }),
	recipe('Mains/Lasagne', 'Lasagne', { totalTime: 120, tags: ['bake'], ingredients: ['eggs', 'pasta sheets'] }),
	recipe('Mains/Omelette', 'Omelette', { totalTime: 10, tags: ['quick'], ingredients: ['eggs'] }),
	recipe('Soups/Gazpacho', 'Gazpacho', { totalTime: 15, tags: ['quick'], hasErrors: true })
];

const agent = createAgent({ allow: () => true });

function names() {
	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	return entries.map((entry) => entry.label);
}

function folderHeadings() {
	return screen.queryAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
}

function shownTitles() {
	return screen.queryAllByRole('listitem').map((item) => within(item).getByRole('link').textContent);
}

test('an agent can search, filter, sort and open a recipe', async () => {
	render(Page, { data: pageData(library, ['Mains', 'Mains/Pasta', 'Soups']), params: {}, form: undefined });

	const labels = names();
	for (const label of ['Search recipes', 'Folder', 'Tag', 'Sort by', 'Carbonara', 'Gazpacho']) {
		expect(labels, `${label} is missing from the snapshot`).toContain(label);
	}

	const result = await agent.act({
		steps: [
			{ ref: 'Search recipes', action: 'setValue', args: ['eggs'] },
			{ ref: 'Folder', action: 'setValue', args: ['Mains'] },
			{ ref: 'Tag', action: 'setValue', args: ['quick'] },
			{ ref: 'Sort by', action: 'setValue', args: ['Total time'] }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(shownTitles()).toEqual(['Omelette', 'Carbonara']);
	expect(nav.url.search).toBe('?q=eggs&folder=Mains&tag=quick&sort=time');

	const open = await agent.act({ steps: [{ ref: 'Omelette', action: 'press' }] });
	expect(open.ok, open.error?.message).toBe(true);
	expect(followed).toEqual(['/recipes/Mains/Omelette']);
});

test('an agent can clear filters that match nothing, and the sort order', async () => {
	nav.url = new URL('http://localhost/?q=tofu&sort=time');
	render(Page, { data: pageData(library, ['Mains', 'Mains/Pasta', 'Soups']), params: {}, form: undefined });
	expect(screen.getByRole('heading', { level: 2, name: 'No recipes match' })).toBeTruthy();
	expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search recipes' }).value).toBe('tofu');
	expect(names()).toContain('Clear filters');

	const result = await agent.act({ steps: [{ ref: 'Clear filters', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(shownTitles()).toEqual(['Omelette', 'Gazpacho', 'Carbonara', 'Lasagne']);
	expect(folderHeadings()).toEqual([]);
	expect(nav.url.search).toBe('?sort=time');
	expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();

	const sort = await agent.act({ steps: [{ ref: 'Sort by', action: 'clear' }] });
	expect(sort.ok, sort.error?.message).toBe(true);
	expect(folderHeadings()).toEqual(['Mains', 'Mains / Pasta', 'Soups']);
	expect(shownTitles()).toEqual(['Lasagne', 'Omelette', 'Carbonara', 'Gazpacho']);
	expect(nav.url.search).toBe('');
});

test('an agent reads the days of the current week on which a recipe is planned', async () => {
	// Sunday 6 December in the browser, but already Monday on the server.
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 23, 30) });
	const days = [
		{ date: '2026-12-02', path: 'Mains/Omelette' },
		{ date: '2026-12-04', path: 'Mains/Omelette' },
		{ date: '2026-12-05', path: 'Mains/Pasta/Omelette' }
	].map(({ date, path }) => ({ date, meals: [{ label: 'Dinner', entries: [{ path }] }] }));
	const currentWeeks = { weeks: [{ week: '2026-W49', days }], error: null } as unknown as PageProps['data']['currentWeeks'];
	const data = pageData(library, ['Mains', 'Mains/Pasta', 'Soups'], { currentWeeks, today: '2026-12-07' });
	const view = render(Page, { data, params: {}, form: undefined });

	await waitFor(() => {
		const entry = agent.snapshot().find(({ label, offPage }) => !offPage && label === 'Omelette');
		expect(entry?.row).toBe('Planned for Wednesday 2 December Wed Planned for Friday 4 December Fri 10 min');
	});

	await view.rerender({ data: { ...data, currentWeeks: { weeks: [], error: 'The week menu cannot be read: EACCES' } } });
	expect(screen.queryByText(/Planned for/v)).toBeNull();
	const problem = screen.getByRole('note', { name: 'Couldn’t read this week’s plan' });
	expect(problem.textContent).toContain('The week menu cannot be read: EACCES');
});

test('an agent can start a library from the empty state', async () => {
	render(Page, { data: pageData([], []), params: {}, form: undefined });
	const labels = names();
	for (const label of ['Write a recipe', 'Import a recipe']) expect(labels).toContain(label);

	const result = await agent.act({
		steps: [
			{ ref: 'Write a recipe', action: 'press' },
			{ ref: 'Import a recipe', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['/new', '/import']);
});

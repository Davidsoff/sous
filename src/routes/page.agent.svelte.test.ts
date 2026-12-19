import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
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

// jsdom can't navigate, so record where a followed link would go instead.
let followed: string[] = [];
function follow(event: MouseEvent) {
	const link = (event.target as Element).closest('a');
	if (!link) return;
	event.preventDefault();
	followed.push(link.getAttribute('href') ?? '');
}
beforeEach(() => {
	followed = [];
	nav.url = new URL('http://localhost/');
	kit.navigate.mockImplementation(async (href: string) => {
		nav.url = new URL(href, 'http://localhost');
	});
	document.addEventListener('click', follow);
});
afterEach(() => {
	document.removeEventListener('click', follow);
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

function pageData(recipes: RecipeSummary[], folders: string[]): PageProps['data'] {
	return {
		user: { name: 'Ada Lovelace', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: true, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
		recipes,
		folders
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

function shownTitles() {
	return screen.queryAllByRole('article').map((card) => card.querySelector('h2')?.textContent.trim());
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
	expect(nav.url.search).toBe('?sort=time');
	expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();

	const sort = await agent.act({ steps: [{ ref: 'Sort by', action: 'clear' }] });
	expect(sort.ok, sort.error?.message).toBe(true);
	expect(shownTitles()).toEqual(['Carbonara', 'Gazpacho', 'Lasagne', 'Omelette']);
	expect(nav.url.search).toBe('');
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

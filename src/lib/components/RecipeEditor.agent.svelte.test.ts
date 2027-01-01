import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import type { RecipeSummary } from '../cooklang/types';
import { NEW_RECIPE } from '../ui/editor';
import RecipeEditor from './RecipeEditor.svelte';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
vi.mock('$app/navigation', () => ({ beforeNavigate: () => {} }));
afterEach(() => {
	vi.unstubAllGlobals();
	toast.dismiss();
});

const agent = createAgent({ allow: () => true });

const saved: RecipeSummary = {
	path: 'Desserts/Tea 2',
	name: 'Tea 2',
	folder: 'Desserts',
	title: 'Tea',
	description: null,
	tags: [],
	image: null,
	servings: null,
	yield: [],
	totalTime: null,
	course: null,
	cuisine: null,
	ingredients: [],
	hasErrors: false
};

const source = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Cooklang' });
const titleInput = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Title' });

test('an agent can title a new recipe, file it in a folder, skip the imported photo and save it', async () => {
	const fetch = vi.fn(async (url: string) =>
		url === '/api/preview' ? Response.json(parseRecipe(NEW_RECIPE)) : Response.json(saved, { status: 201 })
	);
	vi.stubGlobal('fetch', fetch);
	const onSaved = vi.fn();
	render(OverlayHost);
	render(RecipeEditor, {
		path: null,
		text: NEW_RECIPE,
		folders: ['Desserts', 'Mains'],
		maxImageBytes: 2 * 1024 * 1024,
		imageUrl: 'https://example.com/tea.jpg',
		onSaved
	});

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Cancel', 'Save recipe', 'Title', 'Folder', 'Photo', 'Skip the imported photo', 'Commit message', 'Cooklang'])
		expect(labels, `${label} is missing`).toContain(label);

	expect(screen.getByRole('heading', { level: 1, name: 'New recipe' })).toBeTruthy();
	expect(source().value).toBe(NEW_RECIPE);
	expect(titleInput().value).toBe('');
	expect(screen.getByRole<HTMLInputElement>('combobox', { name: 'Folder' }).value).toBe('');
	expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe('/');
	expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
	const preview = screen.getByRole('region', { name: 'Preview', hidden: true });
	await waitFor(() => {
		expect(preview.textContent).toContain('flour');
	});
	expect(fetch).toHaveBeenCalledWith('/api/preview', expect.objectContaining({ body: JSON.stringify({ text: NEW_RECIPE }) }));
	expect(preview.textContent).toContain('Untitled recipe');

	const written = await agent.act({
		steps: [{ ref: 'Cooklang', action: 'setValue', args: [NEW_RECIPE.replace('title: ', 'title: Chai')] }]
	});
	expect(written.ok, written.error?.message).toBe(true);
	expect(titleInput().value).toBe('Chai');
	const titled = await agent.act({ steps: [{ ref: 'Title', action: 'setValue', args: ['Tea'] }] });
	expect(titled.ok, titled.error?.message).toBe(true);
	expect(source().value).toContain('title: Tea\nservings: 2');
	expect(preview.textContent).toContain('Tea');

	const result = await agent.act({
		steps: [
			{ ref: 'Folder', action: 'setValue', args: ['Desserts'] },
			{ ref: 'Skip the imported photo', action: 'press' },
			{ ref: 'Commit message', action: 'setValue', args: ['First tea'] },
			{ ref: 'Save recipe', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	await waitFor(() => {
		expect(kit.navigate).toHaveBeenCalledWith('/recipes/Desserts/Tea%202');
	});
	const body = JSON.stringify({
		text: NEW_RECIPE.replace('title: ', 'title: Tea'),
		title: 'Tea',
		folder: 'Desserts',
		message: 'First tea'
	});
	expect(fetch).toHaveBeenCalledWith('/api/recipes', expect.objectContaining({ method: 'POST', body }));
	expect(fetch.mock.calls.filter(([url]) => url.startsWith('/api/photos/'))).toEqual([]);
	expect(onSaved).toHaveBeenCalledWith(saved);
	expect(await screen.findByText('Saved Tea')).toBeTruthy();
	expect(screen.getByText('A recipe called “Tea” already exists, so this one is saved as “Tea 2”.')).toBeTruthy();
});

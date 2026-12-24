import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import Page from './+page.svelte';
import type { PageProps } from './$types';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
vi.mock('$app/navigation', () => ({ beforeNavigate: () => {} }));
afterEach(() => {
	vi.unstubAllGlobals();
	toast.dismiss();
});

const agent = createAgent({ allow: () => true });

const text = '---\ntitle: Pancakes\n---\nWhisk @flour{200%g}.\n';
const data = {
	user: { name: 'Ada', email: 'ada@example.com' },
	aiEnabled: false,
	sync: { remote: false, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
	currentWeeks: { weeks: [], error: null },
	today: '2026-12-24',
	path: 'Pancakes',
	text,
	parsed: parseRecipe(text),
	summary: {
		path: 'Pancakes',
		name: 'Pancakes',
		folder: '',
		title: 'Pancakes',
		description: null,
		tags: [],
		image: null,
		servings: null,
		totalTime: null,
		course: null,
		cuisine: null,
		ingredients: ['flour'],
		hasErrors: false
	},
	folders: ['Breakfast'],
	maxImageBytes: 15 * 1024 * 1024
} as PageProps['data'];

test('an agent can rename a recipe, move it to a folder and save it', async () => {
	const fetch = vi.fn(async (url: string) =>
		Response.json(url === '/api/preview' ? parseRecipe(text) : { ...data.summary, path: 'Breakfast/Fluffy pancakes' })
	);
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	render(Page, { data, params: { path: 'Pancakes' }, form: undefined });
	expect(screen.getByRole('heading', { level: 1, name: 'Edit Pancakes' })).toBeTruthy();
	expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Cooklang' }).value).toBe(text);
	expect(screen.getByRole('region', { name: 'Preview', hidden: true }).textContent).toContain('flour');
	expect(fetch).not.toHaveBeenCalled();

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Name', 'Folder', 'Photo', 'Commit message', 'Insert Cooklang', 'Cooklang', 'Save recipe', 'Cancel'])
		expect(labels, `${label} is missing`).toContain(label);

	const result = await agent.act({
		steps: [
			{ ref: 'Name', action: 'setValue', args: ['Fluffy pancakes'] },
			{ ref: 'Folder', action: 'setValue', args: ['Breakfast'] },
			{ ref: 'Commit message', action: 'setValue', args: ['Rename pancakes'] },
			{ ref: 'Save recipe', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	await vi.waitFor(() => {
		expect(kit.navigate).toHaveBeenCalledWith('/recipes/Breakfast/Fluffy%20pancakes');
	});
	expect(fetch).toHaveBeenCalledWith(
		'/api/recipes/Pancakes',
		expect.objectContaining({
			method: 'PUT',
			body: JSON.stringify({ text, path: 'Breakfast/Fluffy pancakes', message: 'Rename pancakes' })
		})
	);
});

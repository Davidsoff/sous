import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import { NEW_RECIPE } from '#lib/ui/editor.ts';
import Page from './+page.svelte';
import type { PageProps } from './$types';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
vi.mock('$app/navigation', () => ({ beforeNavigate: () => {} }));
afterEach(() => {
	vi.unstubAllGlobals();
	toast.dismiss();
	sessionStorage.clear();
});

const agent = createAgent({ allow: () => true });

const data = {
	user: { name: 'Ada', email: 'ada@example.com' },
	aiEnabled: false,
	sync: { remote: false, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
	folders: ['Drinks', 'Mains'],
	maxImageBytes: 15 * 1024 * 1024,
	draft: false
} as PageProps['data'];

const empty = parseRecipe('');

test('an agent can write and save a new recipe', async () => {
	const fetch = vi.fn(async (url: string) =>
		url === '/api/preview' ? Response.json(empty) : Response.json({ path: 'Drinks/Tea', title: 'Tea' }, { status: 201 })
	);
	vi.stubGlobal('fetch', fetch);
	// Without ?draft=1 in the link, a stored import draft stays unused.
	sessionStorage.setItem('sous:import-draft', JSON.stringify({ text: 'Brew.', title: 'Old tea', imageUrl: null, warnings: [] }));
	render(OverlayHost);
	render(Page, { data, params: {}, form: undefined });
	expect(screen.getByRole('heading', { level: 1, name: 'New recipe' })).toBeTruthy();
	expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Cooklang' }).value).toBe(NEW_RECIPE);

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Title', 'Folder', 'Photo', 'Commit message', 'Insert Cooklang', 'Cooklang', 'Save recipe'])
		expect(labels, `${label} is missing`).toContain(label);

	const result = await agent.act({
		steps: [
			{ ref: 'Cooklang', action: 'setValue', args: ['Brew @tea{1%bag} for ~{3%minutes}.'] },
			{ ref: 'Title', action: 'setValue', args: ['Tea'] },
			{ ref: 'Folder', action: 'setValue', args: ['Drinks'] },
			{ ref: 'Save recipe', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	await vi.waitFor(() => {
		expect(kit.navigate).toHaveBeenCalledWith('/recipes/Drinks/Tea');
	});
	expect(fetch).toHaveBeenCalledWith(
		'/api/recipes',
		expect.objectContaining({
			method: 'POST',
			body: JSON.stringify({ text: '---\ntitle: Tea\n---\n\nBrew @tea{1%bag} for ~{3%minutes}.', title: 'Tea', folder: 'Drinks' })
		})
	);
});

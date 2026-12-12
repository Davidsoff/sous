import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NEW_RECIPE } from '#lib/ui/editor.ts';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import Page from './+page.svelte';
import type { PageProps } from './$types';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
vi.mock('$app/navigation', () => ({ beforeNavigate: () => {} }));

afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	toast.dismiss();
	sessionStorage.clear();
});

const base = {
	user: { name: 'Ada', email: 'ada@example.com' },
	aiEnabled: false,
	sync: { remote: false, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
	folders: ['Drinks'],
	maxImageBytes: 15 * 1024 * 1024,
	draft: false
};

const empty = parseRecipe('');

function server() {
	const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
		if (url === '/api/preview') return Response.json(empty);
		if (url === '/api/recipes') return Response.json({ path: 'Drinks/Tea', title: 'Tea' }, { status: 201 });
		if (url === '/api/photos/Drinks/Tea') return Response.json({ path: 'Drinks/Tea', title: 'Tea' });
		throw new Error(`Unexpected ${init.method ?? ''} ${url}`);
	});
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

function show(data: Partial<typeof base> = {}) {
	render(OverlayHost);
	render(Page, { data: { ...base, ...data } as PageProps['data'], params: {}, form: undefined });
}

const source = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Cooklang' });

describe('new recipe page', () => {
	it('starts from the template', () => {
		server();
		show();
		expect(screen.getByRole('heading', { level: 1, name: 'New recipe' })).toBeTruthy();
		expect(source().value).toBe(NEW_RECIPE);
		expect(screen.queryByRole('note', { name: 'Import warnings' })).toBeNull();
	});

	it('ignores a stored draft unless the link asks for it', () => {
		server();
		sessionStorage.setItem('sous:import-draft', JSON.stringify({ text: 'Brew.', title: 'Tea', imageUrl: null, warnings: [] }));
		show();
		expect(source().value).toBe(NEW_RECIPE);
	});

	it('opens an imported draft with its title and warnings, then saves its photo and forgets it', async () => {
		const fetch = server();
		const user = userEvent.setup();
		sessionStorage.setItem(
			'sous:import-draft',
			JSON.stringify({
				text: 'Brew @tea{1%bag}.',
				title: 'Tea',
				imageUrl: 'https://example.com/tea.jpg',
				warnings: ['No servings found'],
				method: 'structured'
			})
		);
		show({ draft: true });
		await waitFor(() => {
			expect(source().value).toBe('---\ntitle: Tea\n---\n\nBrew @tea{1%bag}.');
		});
		expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Title' }).value).toBe('Tea');
		expect(screen.getByRole('note', { name: 'Import warnings' }).textContent).toContain('No servings found');
		await user.type(screen.getByRole('combobox', { name: 'Folder' }), 'Drinks');
		await user.click(screen.getByRole('button', { name: 'Save recipe' }));
		await waitFor(() => {
			expect(kit.navigate).toHaveBeenCalledWith('/recipes/Drinks/Tea');
		});
		expect(fetch).toHaveBeenCalledWith(
			'/api/photos/Drinks/Tea',
			expect.objectContaining({ method: 'POST', body: JSON.stringify({ url: 'https://example.com/tea.jpg' }) })
		);
		expect(sessionStorage.getItem('sous:import-draft')).toBeNull();
	});

	it('says when the draft is gone and starts from the template', async () => {
		server();
		show({ draft: true });
		expect(await screen.findByText('The imported recipe is gone')).toBeTruthy();
		expect(source().value).toBe(NEW_RECIPE);
	});
});

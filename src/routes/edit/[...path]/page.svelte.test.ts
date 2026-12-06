import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, it, vi } from 'vitest';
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
});

const text = '---\ntitle: Pancakes\nservings: 2\n---\nWhisk @flour{200%g} with @milk{250%ml}.\n';
const summary = {
	path: 'Breakfast/Pancakes',
	name: 'Pancakes',
	folder: 'Breakfast',
	title: 'Pancakes',
	description: null,
	tags: [],
	image: null,
	servings: 2,
	totalTime: null,
	course: null,
	cuisine: null,
	ingredients: ['flour', 'milk'],
	hasErrors: false
};
const data = {
	user: { name: 'Ada', email: 'ada@example.com' },
	aiEnabled: false,
	sync: { remote: false, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
	path: 'Breakfast/Pancakes',
	text,
	parsed: parseRecipe(text),
	summary,
	folders: ['Breakfast', 'Mains'],
	maxImageBytes: 15 * 1024 * 1024
} as PageProps['data'];

function show() {
	render(OverlayHost);
	render(Page, { data, params: { path: 'Breakfast/Pancakes' }, form: undefined } as unknown as PageProps);
}

it('shows the recipe text with a preview from the load data', () => {
	const fetch = vi.fn();
	vi.stubGlobal('fetch', fetch);
	show();
	expect(screen.getByRole('heading', { level: 1, name: 'Edit Pancakes' })).toBeTruthy();
	expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Cooklang' }).value).toBe(text);
	expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' }).value).toBe('Pancakes');
	expect(screen.getByRole<HTMLInputElement>('combobox', { name: 'Folder' }).value).toBe('Breakfast');
	expect(screen.getByRole('region', { name: 'Preview', hidden: true }).textContent).toContain('flour');
	expect(fetch).not.toHaveBeenCalled();
});

it('saves the edited recipe and returns to it', async () => {
	const fetch = vi.fn(async (url: string) => (url === '/api/preview' ? Response.json(parseRecipe(text)) : Response.json(summary)));
	vi.stubGlobal('fetch', fetch);
	const user = userEvent.setup();
	show();
	await user.type(screen.getByRole('textbox', { name: 'Cooklang' }), 'Serve warm.');
	await user.click(screen.getByRole('button', { name: 'Save recipe' }));
	await waitFor(() => expect(kit.navigate).toHaveBeenCalledWith('/recipes/Breakfast/Pancakes'));
	expect(fetch).toHaveBeenCalledWith(
		'/api/recipes/Breakfast/Pancakes',
		expect.objectContaining({ method: 'PUT', body: JSON.stringify({ text: `${text}Serve warm.` }) })
	);
	expect(await screen.findByText('Saved Pancakes')).toBeTruthy();
});

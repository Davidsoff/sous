import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ParsedRecipe, RecipeSummary } from '../cooklang/types';
import { NEW_RECIPE } from '../ui/editor';
import RecipeEditor from './RecipeEditor.svelte';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
const nav = vi.hoisted(() => ({ guard: null as null | ((navigation: unknown) => void) }));
vi.mock('$app/navigation', () => {
	return {
		beforeNavigate: (callback: (navigation: unknown) => void) => {
			nav.guard = callback;
		}
	};
});
const resize = vi.hoisted(() => ({ resizeImage: vi.fn(async (file: Blob) => new Blob([file], { type: 'image/jpeg' })) }));
vi.mock('#lib/ui/resize.ts', () => resize);

afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	toast.dismiss();
	nav.guard = null;
});

const meta = {
	title: null,
	description: null,
	tags: [],
	servings: null,
	servingsLabel: null,
	author: null,
	sourceName: null,
	sourceUrl: null,
	course: null,
	cuisine: null,
	difficulty: null,
	diet: [],
	time: { total: null, prep: null, cook: null },
	image: null,
	locale: null,
	custom: {}
};

function parsed(title: string | null, warnings: string[] = []): ParsedRecipe {
	return {
		meta: { ...meta, title },
		ingredients: [{ name: 'flour', quantity: null, note: null, optional: false, hidden: false, reference: null, isReference: false }],
		cookware: [],
		timers: [],
		sections: [
			{
				name: null,
				content: [
					{
						type: 'step',
						step: {
							number: 1,
							items: [
								{ type: 'text', value: 'Mix the ' },
								{ type: 'ingredient', index: 0 }
							]
						}
					}
				]
			}
		],
		warnings
	};
}

function summary(path: string, title = path): RecipeSummary {
	return {
		path,
		name: path.split('/').pop()!,
		folder: '',
		title,
		description: null,
		tags: [],
		image: null,
		servings: null,
		totalTime: null,
		course: null,
		cuisine: null,
		ingredients: [],
		hasErrors: false
	};
}

type Handler = (init: RequestInit) => Response | Promise<Response>;

function server(routes: Partial<Record<string, Handler>> = {}) {
	const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
		const key = `${init.method ?? 'GET'} ${url}`;
		const handler = routes[key] ?? (url === '/api/preview' ? () => Response.json(parsed('Preview')) : undefined);
		if (!handler) throw new Error(`Unexpected ${key}`);
		return handler(init);
	});
	vi.stubGlobal('fetch', fetch);
	const calls = (key: string) =>
		fetch.mock.calls.filter(([url, init]) => `${init?.method ?? 'GET'} ${url}` === key).map(([, init]) => init!);
	return { fetch, calls };
}

const body = (init: RequestInit | undefined) => JSON.parse(init?.body as string) as { text?: string; folder?: string };

function editNew(props: Partial<Parameters<typeof RecipeEditor>[1]> = {}) {
	render(OverlayHost);
	return render(RecipeEditor, { path: null, text: NEW_RECIPE, folders: ['Desserts', 'Mains'], maxImageBytes: 2 * 1024 * 1024, ...props });
}

function editPasta(props: Partial<Parameters<typeof RecipeEditor>[1]> = {}) {
	render(OverlayHost);
	return render(RecipeEditor, {
		path: 'Mains/Pasta',
		text: '---\ntitle: Pasta\n---\nBoil @pasta{}.\n',
		parsed: parsed('Pasta'),
		image: '/images/Mains/Pasta.jpg',
		folders: ['Desserts', 'Mains'],
		maxImageBytes: 2 * 1024 * 1024,
		...props
	});
}

const source = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Cooklang' });
const titleInput = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Title' });
const folderInput = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Folder' });
const save = () => screen.getByRole('button', { name: 'Save recipe' });

describe('RecipeEditor for a new recipe', () => {
	it('starts from the template and previews it right away', async () => {
		const { calls } = server();
		editNew();
		expect(screen.getByRole('heading', { level: 1, name: 'New recipe' })).toBeTruthy();
		expect(source().value).toBe(NEW_RECIPE);
		expect(titleInput().value).toBe('');
		expect(folderInput().value).toBe('');
		expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe('/');
		expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
		await waitFor(() => {
			expect(calls('POST /api/preview')).toHaveLength(1);
		});
		expect(body(calls('POST /api/preview')[0])).toEqual({ text: NEW_RECIPE });
		await waitFor(() => {
			expect(screen.getByRole('region', { name: 'Preview', hidden: true }).textContent).toContain('Mix the flour');
		});
		expect(screen.getByRole('region', { name: 'Preview', hidden: true }).textContent).toContain('Preview');
	});

	it('keeps the title field and the front matter title in step', async () => {
		server();
		const user = userEvent.setup();
		editNew();
		await user.type(titleInput(), 'Tea');
		expect(source().value).toContain('title: Tea\nservings: 2');
		await user.clear(source());
		await user.type(source(), '---{enter}title: Chai{enter}---{enter}Brew.');
		expect(titleInput().value).toBe('Chai');
	});

	it('updates the preview a moment after typing stops and shows its warnings', async () => {
		const { calls } = server({ 'POST /api/preview': () => Response.json(parsed('Soup', ['Line 3: unknown timer'])) });
		const user = userEvent.setup();
		editNew();
		await waitFor(() => {
			expect(calls('POST /api/preview')).toHaveLength(1);
		});
		await user.type(source(), 'abc');
		await waitFor(() => {
			expect(calls('POST /api/preview')).toHaveLength(2);
		});
		expect(body(calls('POST /api/preview')[1]).text).toBe(`${NEW_RECIPE}abc`);
		expect(await screen.findByRole('note', { name: 'Problems in this recipe', hidden: true })).toBeTruthy();
		expect(screen.getByText('Line 3: unknown timer')).toBeTruthy();
	});

	it('says when the preview fails and keeps the last good one', async () => {
		let isFail = false;
		server({
			'POST /api/preview': () => (isFail ? Response.json({ message: 'Parser crashed' }, { status: 500 }) : Response.json(parsed('Soup')))
		});
		const user = userEvent.setup();
		editNew();
		expect(await screen.findByText('Soup')).toBeTruthy();
		isFail = true;
		await user.type(source(), 'x');
		const status = await screen.findByRole('status', { hidden: true });
		expect(status.textContent).toBe('The preview couldn’t be updated: Parser crashed');
		expect(screen.getByText('Soup')).toBeTruthy();
	});

	it('inserts Cooklang from the toolbar around the selection', async () => {
		server();
		const user = userEvent.setup();
		editNew({ text: 'Add salt.' });
		expect(screen.getByRole('toolbar', { name: 'Insert Cooklang' })).toBeTruthy();
		for (const name of ['Ingredient', 'Cookware', 'Timer', 'Section', 'Note']) expect(screen.getByRole('button', { name })).toBeTruthy();
		source().setSelectionRange(4, 8);
		await user.click(screen.getByRole('button', { name: 'Ingredient' }));
		expect(source().value).toBe('Add @salt{}.');
		expect(document.activeElement).toBe(source());
		expect([source().selectionStart, source().selectionEnd]).toEqual([10, 10]);
		source().setSelectionRange(12, 12);
		await user.click(screen.getByRole('button', { name: 'Note' }));
		expect(source().value).toBe('Add @salt{}.\n\n> Note');
		expect([source().selectionStart, source().selectionEnd]).toEqual([14, 20]);
		await user.click(screen.getByRole('button', { name: 'Timer' }));
		expect(source().value).toBe('Add @salt{}.\n\n~{10%minutes}');
	});

	it('saves the recipe with its title and folder, then opens it', async () => {
		const { calls } = server({ 'POST /api/recipes': () => Response.json(summary('Drinks/Tea', 'Tea'), { status: 201 }) });
		const onSaved = vi.fn();
		const user = userEvent.setup();
		editNew({ onSaved });
		await user.type(titleInput(), 'Tea');
		await user.type(folderInput(), 'Drinks');
		await user.type(screen.getByRole('textbox', { name: 'Commit message' }), 'First tea');
		await user.click(save());
		await waitFor(() => {
			expect(kit.navigate).toHaveBeenCalledWith('/recipes/Drinks/Tea');
		});
		const [request] = calls('POST /api/recipes');
		expect(body(request)).toEqual({
			text: NEW_RECIPE.replace('title: ', 'title: Tea'),
			title: 'Tea',
			folder: 'Drinks',
			message: 'First tea'
		});
		expect(onSaved).toHaveBeenCalledWith(summary('Drinks/Tea', 'Tea'));
		expect(await screen.findByText('Saved Tea')).toBeTruthy();
		expect(calls('PUT /api/photos/Drinks/Tea')).toHaveLength(0);
	});

	it('says when the title was taken and the recipe got a numbered name', async () => {
		server({ 'POST /api/recipes': () => Response.json(summary('Tea 2', 'Tea'), { status: 201 }) });
		const user = userEvent.setup();
		editNew();
		await user.type(titleInput(), 'Tea');
		await user.click(save());
		expect(await screen.findByText('Saved Tea')).toBeTruthy();
		expect(screen.getByText('A recipe called “Tea” already exists, so this one is saved as “Tea 2”.')).toBeTruthy();
		expect(kit.navigate).toHaveBeenCalledWith('/recipes/Tea%202');
	});

	it('mentions the numbered name next to a photo problem', async () => {
		server({
			'POST /api/recipes': () => Response.json(summary('Tea 2', 'Tea'), { status: 201 }),
			'POST /api/photos/Tea%202': () => Response.json({ message: 'The page refused the download' }, { status: 502 })
		});
		const user = userEvent.setup();
		editNew({ text: '---\ntitle: Tea\n---\n\nBrew.', imageUrl: 'https://example.com/tea.jpg' });
		await user.click(save());
		expect(await screen.findByText('Saved Tea, but not its photo')).toBeTruthy();
		expect(
			screen.getByText('A recipe called “Tea” already exists, so this one is saved as “Tea 2”. The page refused the download')
		).toBeTruthy();
	});

	it('picks an existing folder from the list', async () => {
		const { calls } = server({ 'POST /api/recipes': () => Response.json(summary('Desserts/Pie'), { status: 201 }) });
		const user = userEvent.setup();
		editNew();
		await user.click(folderInput());
		await user.click(await screen.findByRole('option', { name: 'Desserts' }));
		await user.click(save());
		await waitFor(() => {
			expect(calls('POST /api/recipes')).toHaveLength(1);
		});
		expect(body(calls('POST /api/recipes')[0]).folder).toBe('Desserts');
	});

	it('saves with Ctrl+S and Cmd+S, once at a time', async () => {
		const { calls } = server({ 'POST /api/recipes': () => Response.json(summary('Tea'), { status: 201 }) });
		editNew();
		await fireEvent.keyDown(document, { key: 's', ctrlKey: true });
		await fireEvent.keyDown(document, { key: 's', metaKey: true });
		await fireEvent.keyDown(document, { key: 'a', ctrlKey: true });
		await waitFor(() => {
			expect(kit.navigate).toHaveBeenCalledWith('/recipes/Tea');
		});
		expect(calls('POST /api/recipes')).toHaveLength(1);
	});

	it('refuses to save an empty recipe', async () => {
		const { calls } = server();
		const user = userEvent.setup();
		editNew();
		await user.clear(source());
		await user.click(save());
		expect(await screen.findByText('Write the recipe before saving it.')).toBeTruthy();
		expect(source().getAttribute('aria-invalid')).toBe('true');
		expect(calls('POST /api/recipes')).toHaveLength(0);
		await user.type(source(), 'Mix.');
		expect(source().hasAttribute('aria-invalid')).toBe(false);
	});

	it('shows a taken title next to the title and a bad folder next to the folder', async () => {
		let status = 409;
		server({
			'POST /api/recipes': () =>
				Response.json({ message: status === 409 ? 'A recipe called Tea already exists' : 'Hidden folders are not allowed' }, { status })
		});
		const user = userEvent.setup();
		editNew();
		await user.click(save());
		expect(await screen.findByText('A recipe called Tea already exists')).toBeTruthy();
		expect(titleInput().getAttribute('aria-invalid')).toBe('true');
		status = 400;
		await user.type(folderInput(), '.git');
		await user.click(save());
		const element = await screen.findByText('Hidden folders are not allowed');
		expect(element.getAttribute('role')).toBe('alert');
		expect(titleInput().hasAttribute('aria-invalid')).toBe(false);
		expect(kit.navigate).not.toHaveBeenCalled();
	});

	it('shows other failures above the form', async () => {
		server({ 'POST /api/recipes': () => Response.json({ message: 'Disk full' }, { status: 500 }) });
		const user = userEvent.setup();
		editNew();
		await user.click(save());
		const element = await screen.findByText('Disk full');
		expect(element.getAttribute('role')).toBe('alert');
		expect(save().hasAttribute('disabled')).toBe(false);
	});

	it('shows import warnings and saves the imported photo after the recipe', async () => {
		const { calls } = server({
			'POST /api/recipes': () => Response.json(summary('Tea'), { status: 201 }),
			'POST /api/photos/Tea': () => Response.json(summary('Tea'))
		});
		const user = userEvent.setup();
		editNew({ text: 'Brew.', warnings: ['No servings found'], imageUrl: 'https://example.com/tea.jpg', startDirty: true });
		expect(screen.getByRole('note', { name: 'Import warnings' }).textContent).toContain('No servings found');
		expect(screen.getByText('The photo from the imported page is saved with the recipe.')).toBeTruthy();
		await user.click(save());
		await waitFor(() => {
			expect(kit.navigate).toHaveBeenCalledWith('/recipes/Tea');
		});
		expect(body(calls('POST /api/photos/Tea')[0])).toEqual({ url: 'https://example.com/tea.jpg' });
	});

	it('can skip the imported photo', async () => {
		const { calls } = server({ 'POST /api/recipes': () => Response.json(summary('Tea'), { status: 201 }) });
		const user = userEvent.setup();
		editNew({ text: 'Brew.', imageUrl: 'https://example.com/tea.jpg' });
		await user.click(screen.getByRole('button', { name: 'Skip the imported photo' }));
		expect(screen.queryByText('The photo from the imported page is saved with the recipe.')).toBeNull();
		await user.click(save());
		await waitFor(() => {
			expect(kit.navigate).toHaveBeenCalled();
		});
		expect(calls('POST /api/photos/Tea')).toHaveLength(0);
	});

	it('still opens the saved recipe when its photo fails, with a warning', async () => {
		server({
			'POST /api/recipes': () => Response.json(summary('Tea'), { status: 201 }),
			'POST /api/photos/Tea': () => Response.json({ message: 'The page refused the download' }, { status: 502 })
		});
		const user = userEvent.setup();
		editNew({ text: 'Brew.', imageUrl: 'https://example.com/tea.jpg' });
		await user.click(save());
		expect(await screen.findByText('Saved Tea, but not its photo')).toBeTruthy();
		expect(screen.getByText('The page refused the download')).toBeTruthy();
		expect(kit.navigate).toHaveBeenCalledWith('/recipes/Tea');
	});
});

describe('RecipeEditor for an existing recipe', () => {
	it('shows the recipe with its name, folder and photo, without asking for a preview', async () => {
		const { calls } = server();
		editPasta();
		expect(screen.getByRole('heading', { level: 1, name: 'Edit Pasta' })).toBeTruthy();
		expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' }).value).toBe('Pasta');
		expect(folderInput().value).toBe('Mains');
		expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();
		expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe('/recipes/Mains/Pasta');
		expect(document.querySelector('img')?.getAttribute('src')).toBe('/images/Mains/Pasta.jpg');
		expect(screen.getByRole('button', { name: /^Photo/v }).textContent).toContain('Replace photo');
		expect(screen.getByRole('region', { name: 'Preview', hidden: true }).textContent).toContain('Pasta');
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(calls('POST /api/preview')).toHaveLength(0);
	});

	it('saves changes in place', async () => {
		const { calls } = server({ 'PUT /api/recipes/Mains/Pasta': () => Response.json(summary('Mains/Pasta', 'Pasta')) });
		const user = userEvent.setup();
		editPasta();
		await user.type(source(), 'Salt it.');
		await user.click(save());
		await waitFor(() => {
			expect(kit.navigate).toHaveBeenCalledWith('/recipes/Mains/Pasta');
		});
		expect(body(calls('PUT /api/recipes/Mains/Pasta')[0])).toEqual({ text: '---\ntitle: Pasta\n---\nBoil @pasta{}.\nSalt it.' });
	});

	it('renames and moves the recipe', async () => {
		const { calls } = server({ 'PUT /api/recipes/Mains/Pasta': () => Response.json(summary('Quick/Spaghetti', 'Pasta')) });
		const user = userEvent.setup();
		editPasta();
		const name = screen.getByRole('textbox', { name: 'Name' });
		await user.clear(name);
		await user.type(name, 'Spaghetti');
		await user.clear(folderInput());
		await user.type(folderInput(), 'Quick');
		await user.type(screen.getByRole('textbox', { name: 'Commit message' }), 'Rename');
		await user.click(save());
		await waitFor(() => {
			expect(kit.navigate).toHaveBeenCalledWith('/recipes/Quick/Spaghetti');
		});
		expect(body(calls('PUT /api/recipes/Mains/Pasta')[0])).toMatchObject({ path: 'Quick/Spaghetti', message: 'Rename' });
	});

	it('shows a taken name next to the name', async () => {
		server({
			'PUT /api/recipes/Mains/Pasta': () => Response.json({ message: 'A recipe called Mains/Soup already exists' }, { status: 409 })
		});
		const user = userEvent.setup();
		editPasta();
		const name = screen.getByRole('textbox', { name: 'Name' });
		await user.clear(name);
		await user.click(save());
		expect(await screen.findByText('Give the recipe a name.')).toBeTruthy();
		await user.type(name, 'Soup');
		expect(name.hasAttribute('aria-invalid')).toBe(false);
		await user.click(save());
		expect(await screen.findByText('A recipe called Mains/Soup already exists')).toBeTruthy();
		expect(name.getAttribute('aria-invalid')).toBe('true');
		expect(kit.navigate).not.toHaveBeenCalled();
	});

	it('uploads a chosen photo, resized, after saving', async () => {
		const { calls } = server({
			'PUT /api/recipes/Mains/Pasta': () => Response.json(summary('Mains/Pasta', 'Pasta')),
			'PUT /api/photos/Mains/Pasta': () => Response.json(summary('Mains/Pasta', 'Pasta'))
		});
		const user = userEvent.setup({ pointerEventsCheck: 0 });
		const { container } = editPasta();
		const file = new File(['pixels'], 'pasta.png', { type: 'image/png' });
		await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, file);
		expect(screen.getByRole('list', { name: 'New photo' }).textContent).toContain('pasta.png');
		expect(container.querySelector('img.chosen')?.getAttribute('src')).toMatch(/^blob:/v);
		await user.click(save());
		await waitFor(() => {
			expect(kit.navigate).toHaveBeenCalledWith('/recipes/Mains/Pasta');
		});
		expect(resize.resizeImage).toHaveBeenCalledWith(file);
		const upload = calls('PUT /api/photos/Mains/Pasta').at(0);
		expect(upload?.body).toBeInstanceOf(Blob);
		expect((upload?.headers as Record<string, string>)['content-type']).toBe('image/jpeg');
		expect(await screen.findByText('Saved Pasta')).toBeTruthy();
	});

	it('refuses a photo that is too large or not an image', async () => {
		server();
		const user = userEvent.setup({ pointerEventsCheck: 0, applyAccept: false });
		const { container } = editPasta({ maxImageBytes: 4 });
		const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
		await user.upload(input, new File(['too many bytes'], 'big.jpg', { type: 'image/jpeg' }));
		expect(await screen.findByText('That photo is larger than 0.0 MB. Pick a smaller one.')).toBeTruthy();
		await user.upload(input, new File(['x'], 'notes.txt', { type: 'text/plain' }));
		expect(await screen.findByText('Pick a JPEG, PNG, WebP or HEIC photo.')).toBeTruthy();
		expect(screen.queryByText('notes.txt')).toBeNull();
	});
});

function navigation(type = 'link', to: string | null = '/plan') {
	return {
		type,
		to: to ? { url: new URL(to, 'https://x') } : null,
		cancel: vi.fn()
	};
}

describe('unsaved changes', () => {
	it('lets navigation through while nothing changed', () => {
		server();
		editPasta();
		const away = navigation();
		nav.guard!(away);
		expect(away.cancel).not.toHaveBeenCalled();
		const event = new Event('beforeunload', { cancelable: true });
		dispatchEvent(event);
		expect(event.defaultPrevented).toBe(false);
	});

	it('asks before leaving with changes, and stays when told to', async () => {
		server();
		const user = userEvent.setup();
		editPasta();
		await user.type(source(), 'x');
		const away = navigation();
		nav.guard!(away);
		expect(away.cancel).toHaveBeenCalled();
		expect(await screen.findByRole('alertdialog', { name: 'Leave without saving?' })).toBeTruthy();
		await user.click(screen.getByRole('button', { name: 'Keep editing' }));
		await waitFor(() => {
			expect(screen.queryByRole('alertdialog')).toBeNull();
		});
		expect(kit.navigate).not.toHaveBeenCalled();
	});

	it('leaves after discarding the changes', async () => {
		server();
		const user = userEvent.setup();
		editPasta();
		await user.type(screen.getByRole('textbox', { name: 'Name' }), 's');
		nav.guard!(navigation());
		await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
		await waitFor(() => {
			expect(kit.navigate).toHaveBeenCalledWith(new URL('https://x/plan'));
		});
		const again = navigation();
		nav.guard!(again);
		expect(again.cancel).not.toHaveBeenCalled();
	});

	it('leaves closing the tab to the browser’s own question', async () => {
		server();
		editNew({ startDirty: true });
		const close = navigation('leave', null);
		nav.guard!(close);
		expect(close.cancel).not.toHaveBeenCalled();
		const external = navigation('link', null);
		nav.guard!(external);
		expect(external.cancel).not.toHaveBeenCalled();
		const event = new Event('beforeunload', { cancelable: true });
		dispatchEvent(event);
		expect(event.defaultPrevented).toBe(true);
	});

	it('counts a moved folder and a chosen photo as changes, and lets the saved recipe open', async () => {
		server({ 'PUT /api/recipes/Mains/Pasta': () => Response.json(summary('Desserts/Pasta')) });
		const user = userEvent.setup();
		editPasta();
		await user.clear(folderInput());
		await user.type(folderInput(), 'Desserts');
		const away = navigation();
		nav.guard!(away);
		expect(away.cancel).toHaveBeenCalled();
		await user.click(await screen.findByRole('button', { name: 'Keep editing' }));
		await user.click(save());
		await waitFor(() => {
			expect(kit.navigate).toHaveBeenCalledWith('/recipes/Desserts/Pasta');
		});
		const after = navigation();
		nav.guard!(after);
		expect(after.cancel).not.toHaveBeenCalled();
	});
});

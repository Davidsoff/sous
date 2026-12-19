import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Page from './+page.svelte';
import { draft, pageData } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
const resize = vi.hoisted(() => ({ resizeImage: vi.fn(async (file: Blob) => new Blob([file], { type: 'image/jpeg' })) }));
vi.mock('#lib/ui/resize.ts', () => resize);

beforeEach(() => {
	sessionStorage.clear();
	kit.navigate.mockClear();
	resize.resizeImage.mockClear();
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	toast.dismiss();
});

function show(data = pageData()) {
	render(OverlayHost);
	render(Page, { data, params: {}, form: undefined });
}

// The open tab, without ui-sdk's announcer region, which repeats a field error for a while.
const panel = () => within(screen.getByRole('tabpanel'));

function answer(response: () => Response) {
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) => response());
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

// Resolves only when the request is aborted, like a real fetch.
function hang() {
	const fetch = vi.fn((_url: string, init?: RequestInit) => {
		return new Promise<Response>((_resolve, reject) => {
			init?.signal?.addEventListener('abort', () => {
				reject(new DOMException('The operation was aborted.', 'AbortError'));
			});
		});
	});
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

function jsonBody(fetch: ReturnType<typeof answer>): unknown {
	const body = fetch.mock.calls[0][1]?.body;
	return JSON.parse(typeof body === 'string' ? body : '');
}

async function expectDraftOpened(shouldReplace = false) {
	await waitFor(() => {
		expect(kit.navigate).toHaveBeenCalledWith('/new?draft=1', { replace: shouldReplace });
	});
	expect(JSON.parse(sessionStorage.getItem('sous:import-draft') ?? 'null')).toEqual(draft);
}

describe('web page', () => {
	it('imports an address with the AI choice and opens the draft', async () => {
		const fetch = answer(() => Response.json(draft));
		show();
		const user = userEvent.setup();
		expect(screen.getByRole('heading', { level: 1, name: 'Import a recipe' })).toBeTruthy();
		expect(screen.getByRole('tab', { name: 'Web page', selected: true })).toBeTruthy();
		await user.type(screen.getByLabelText('Web address'), 'https://recipes.example/pie');
		await user.click(screen.getByRole('switch', { name: 'Use AI' }));
		await user.click(screen.getByRole('button', { name: 'Import page' }));

		await expectDraftOpened();
		expect(fetch).toHaveBeenCalledWith('/api/import', expect.objectContaining({ method: 'POST' }));
		expect(jsonBody(fetch)).toEqual({ url: 'https://recipes.example/pie', ai: true });
	});

	it('submits with Enter and leaves AI off by default', async () => {
		const fetch = answer(() => Response.json(draft));
		show();
		await userEvent.setup().type(screen.getByLabelText('Web address'), ' https://recipes.example/pie {enter}');
		await expectDraftOpened();
		expect(jsonBody(fetch)).toEqual({ url: 'https://recipes.example/pie', ai: false });
	});

	it('without AI, has no switch, explains structured data and sends only the address', async () => {
		const fetch = answer(() => Response.json(draft));
		show(pageData({ aiEnabled: false }));
		expect(screen.queryByRole('switch')).toBeNull();
		expect(screen.getByText(/recipe data that most recipe sites include/v)).toBeTruthy();
		const user = userEvent.setup();
		await user.type(screen.getByLabelText('Web address'), 'https://recipes.example/pie');
		await user.click(screen.getByRole('button', { name: 'Import page' }));
		await expectDraftOpened();
		expect(jsonBody(fetch)).toEqual({ url: 'https://recipes.example/pie' });
	});

	it('refuses something that is not a web address until it is fixed', async () => {
		const fetch = answer(() => Response.json(draft));
		show();
		const user = userEvent.setup();
		const field = screen.getByLabelText('Web address');
		await user.type(field, 'recipes.example/pie');
		await user.click(screen.getByRole('button', { name: 'Import page' }));
		expect(await panel().findByText('Enter a web address that starts with http:// or https://')).toBeTruthy();
		expect(fetch).not.toHaveBeenCalled();
		await user.type(field, 'x');
		expect(panel().queryByText('Enter a web address that starts with http:// or https://')).toBeNull();
	});

	it('shows the server’s reason when the page has no recipe', async () => {
		answer(() => Response.json({ message: 'No recipe was found in that' }, { status: 422 }));
		show();
		const user = userEvent.setup();
		await user.type(screen.getByLabelText('Web address'), 'https://example.com');
		await user.click(screen.getByRole('button', { name: 'Import page' }));
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toContain('That doesn’t look like a recipe');
		expect(alert.textContent).toContain('No recipe was found in that');
		expect(kit.navigate).not.toHaveBeenCalled();
		expect(sessionStorage.getItem('sous:import-draft')).toBeNull();
	});

	it('shows provider errors', async () => {
		answer(() => Response.json({ message: 'The AI model could not be reached: timeout' }, { status: 502 }));
		show();
		const user = userEvent.setup();
		await user.type(screen.getByLabelText('Web address'), 'https://example.com');
		await user.click(screen.getByRole('button', { name: 'Import page' }));
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toContain('The site or the AI model didn’t answer properly');
		expect(alert.textContent).toContain('timeout');
	});

	it('shows progress, disables the inputs and cancels the request', async () => {
		const fetch = hang();
		show();
		const user = userEvent.setup();
		const field = screen.getByLabelText<HTMLInputElement>('Web address');
		await user.type(field, 'https://example.com');
		await user.click(screen.getByRole('button', { name: 'Import page' }));

		const progress = await screen.findByRole('progressbar', { name: 'Importing…' });
		expect(progress.hasAttribute('aria-valuenow')).toBe(false);
		expect(field.disabled).toBe(true);
		expect(Object.hasOwn(screen.getByRole('switch', { name: 'Use AI' }).dataset, 'disabled')).toBe(true);
		expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Import page' }).disabled).toBe(true);
		expect(Object.hasOwn(screen.getByRole('tab', { name: 'Text' }).dataset, 'disabled')).toBe(true);
		const signal = fetch.mock.calls[0][1]?.signal;
		if (!signal) throw new Error('The request has no abort signal');

		await user.click(screen.getByRole('button', { name: 'Cancel import' }));
		expect(signal.aborted).toBe(true);
		await waitFor(() => {
			expect(screen.queryByRole('progressbar')).toBeNull();
		});
		expect(field.disabled).toBe(false);
		expect(screen.queryByRole('alert')).toBeNull();
		expect(kit.navigate).not.toHaveBeenCalled();
	});

	it('explains when the draft can’t be kept', async () => {
		answer(() => Response.json(draft));
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('QuotaExceededError');
		});
		show();
		const user = userEvent.setup();
		await user.type(screen.getByLabelText('Web address'), 'https://example.com');
		await user.click(screen.getByRole('button', { name: 'Import page' }));
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toContain('Couldn’t open the draft');
		expect(kit.navigate).not.toHaveBeenCalled();
	});

	it('starts importing a shared address and replaces the history entry', async () => {
		const fetch = answer(() => Response.json(draft));
		show(pageData({ sharedUrl: 'https://recipes.example/pie' }));
		expect(screen.getByLabelText<HTMLInputElement>('Web address').value).toBe('https://recipes.example/pie');
		await expectDraftOpened(true);
		expect(jsonBody(fetch)).toEqual({ url: 'https://recipes.example/pie', ai: false });
	});

	it('offers a bookmarklet for this server', () => {
		show();
		const link = screen.getByRole('link', { name: 'Import to Sous' });
		expect(link.getAttribute('href')).toBe('javascript:location.href="https://sous.example/import?url="+encodeURIComponent(location.href)');
	});
});

describe('text', () => {
	it('imports pasted text', async () => {
		const fetch = answer(() => Response.json(draft));
		show();
		const user = userEvent.setup();
		await user.click(screen.getByRole('tab', { name: 'Text' }));
		await user.type(screen.getByLabelText('Recipe text'), 'Apple pie. 3 apples.');
		await user.click(screen.getByRole('button', { name: 'Import text' }));
		await expectDraftOpened();
		expect(jsonBody(fetch)).toEqual({ text: 'Apple pie. 3 apples.' });
	});

	it('asks for text before sending', async () => {
		const fetch = answer(() => Response.json(draft));
		show();
		const user = userEvent.setup();
		await user.click(screen.getByRole('tab', { name: 'Text' }));
		await user.click(screen.getByRole('button', { name: 'Import text' }));
		expect(await panel().findByText('Paste the recipe first')).toBeTruthy();
		expect(fetch).not.toHaveBeenCalled();
		await user.type(screen.getByLabelText('Recipe text'), 'x');
		expect(panel().queryByText('Paste the recipe first')).toBeNull();
	});

	it('explains that text needs AI when it is off', async () => {
		show(pageData({ aiEnabled: false }));
		await userEvent.setup().click(screen.getByRole('tab', { name: 'Text' }));
		expect(screen.getByText(/Turning pasted text into a recipe needs AI/v)).toBeTruthy();
		expect(screen.queryByLabelText('Recipe text')).toBeNull();
		expect(screen.queryByRole('button', { name: 'Import text' })).toBeNull();
	});
});

const photo = (name: string, type = 'image/png') => new File(['data'], name, { type });

async function choose(files: File[]) {
	const user = userEvent.setup({ pointerEventsCheck: 0 });
	await user.click(screen.getByRole('tab', { name: 'Photos' }));
	await user.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, files);
	return user;
}

describe('photos', () => {
	it('resizes each photo and sends them with the note as form data', async () => {
		const fetch = answer(() => Response.json(draft));
		show();
		const user = await choose([photo('page-1.png'), photo('page-2.jpg', 'image/jpeg')]);
		expect(screen.getByText('2 of 8 photos', { exact: false })).toBeTruthy();
		await user.type(screen.getByLabelText('Note for the AI'), 'serves 4');
		await user.click(screen.getByRole('button', { name: 'Import photos' }));

		await expectDraftOpened();
		expect(resize.resizeImage).toHaveBeenCalledTimes(2);
		const body = fetch.mock.calls[0][1]?.body as FormData;
		expect(body).toBeInstanceOf(FormData);
		expect((body.getAll('photos') as File[]).map((file) => [file.name, file.type])).toEqual([
			['photo-1.jpg', 'image/jpeg'],
			['photo-2.jpg', 'image/jpeg']
		]);
		expect(body.get('note')).toBe('serves 4');
		expect(fetch.mock.calls[0][1]?.headers).not.toHaveProperty('content-type');
	});

	it('asks for a photo before sending', async () => {
		const fetch = answer(() => Response.json(draft));
		show();
		const user = userEvent.setup();
		await user.click(screen.getByRole('tab', { name: 'Photos' }));
		expect(screen.getByText('No photos chosen', { exact: false })).toBeTruthy();
		await user.click(screen.getByRole('button', { name: 'Import photos' }));
		expect(await screen.findByText('Choose at least one photo')).toBeTruthy();
		expect(fetch).not.toHaveBeenCalled();
	});

	it('leaves out photos past the limit and says so', async () => {
		show();
		await choose(Array.from({ length: 9 }, (_, index) => photo(`p${String(index)}.png`)));
		expect(await screen.findByText('Add at most 8 photos. Left out: p8.png')).toBeTruthy();
		expect(screen.getByText('8 of 8 photos', { exact: false })).toBeTruthy();
	});

	it('leaves out files that are not photos', async () => {
		show();
		const user = userEvent.setup({ pointerEventsCheck: 0, applyAccept: false });
		await user.click(screen.getByRole('tab', { name: 'Photos' }));
		await user.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, [photo('notes.txt', 'text/plain')]);
		expect(await screen.findByText('Only JPEG, PNG, WebP or HEIC photos can be imported. Left out: notes.txt')).toBeTruthy();
	});

	it('cancels while photos are being resized', async () => {
		const fetch = answer(() => Response.json(draft));
		const gate = Promise.withResolvers<undefined>();
		resize.resizeImage.mockImplementationOnce(async (file: Blob) => {
			await gate.promise;
			return file;
		});
		show();
		const user = await choose([photo('page.png')]);
		await user.click(screen.getByRole('button', { name: 'Import photos' }));
		await user.click(await screen.findByRole('button', { name: 'Cancel import' }));
		gate.resolve(undefined);
		await waitFor(() => {
			expect(screen.queryByRole('progressbar')).toBeNull();
		});
		expect(fetch).not.toHaveBeenCalled();
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('explains that photos need AI when it is off', async () => {
		show(pageData({ aiEnabled: false }));
		await userEvent.setup().click(screen.getByRole('tab', { name: 'Photos' }));
		expect(screen.getByText(/Reading photos needs an AI model/v)).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Import photos' })).toBeNull();
	});
});

import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api';
import {
	bookmarklet,
	importErrorTitle,
	isAbort,
	isWebAddress,
	MAX_NOTE_LENGTH,
	photoCountText,
	photoForm,
	photoName,
	sharedUrl,
	didStoreDraft,
	withSignal,
	type Draft
} from './import';

afterEach(() => vi.unstubAllGlobals());

const draft: Draft = { text: '>> title: Soup\n', title: 'Soup', imageUrl: null, warnings: ['w'], method: 'structured' };

describe('isWebAddress', () => {
	it('accepts http and https addresses, trimmed', () => {
		expect(isWebAddress('https://example.com/soup')).toBe(true);
		expect(isWebAddress('  https://example.com  ')).toBe(true);
		expect(isWebAddress('\u{A0}https://example.com\u{A0}')).toBe(true);
	});

	it('rejects other schemes and things that are not addresses', () => {
		expect(isWebAddress('ftp://example.com')).toBe(false);
		expect(isWebAddress('javascript:alert(1)')).toBe(false);
		expect(isWebAddress('example.com')).toBe(false);
		expect(isWebAddress('')).toBe(false);
		expect(isWebAddress('file:///etc/passwd')).toBe(false);
	});
});

function params(query: string): URLSearchParams {
	return new URLSearchParams(query);
}

describe('sharedUrl', () => {
	it('reads the url parameter', () => {
		expect(sharedUrl(params('url=https%3A%2F%2Fexample.com%2Fa'))).toBe('https://example.com/a');
		expect(sharedUrl(params('url=%20https%3A%2F%2Fexample.com%2Fa%20'))).toBe('https://example.com/a');
		expect(sharedUrl(params("url=https%3A%2F%2Fexample.com%2Fmom's-pie"))).toBe("https://example.com/mom's-pie");
	});

	it('finds an address inside shared text or title', () => {
		expect(sharedUrl(params('text=Try%20this%20https%3A%2F%2Fexample.com%2Fb%20yum'))).toBe('https://example.com/b');
		expect(sharedUrl(params('title=https%3A%2F%2Fexample.com%2Fc'))).toBe('https://example.com/c');
	});

	it('prefers url over text and skips values without an address', () => {
		expect(sharedUrl(params('url=https%3A%2F%2Fa.example&text=https%3A%2F%2Fb.example'))).toBe('https://a.example');
		expect(sharedUrl(params('url=%20&text=no%20link&title=https%3A%2F%2Fc.example'))).toBe('https://c.example');
		expect(sharedUrl(params('url=not-a-url'))).toBeNull();
		expect(sharedUrl(params(''))).toBeNull();
	});

	it('ignores addresses with other schemes in text', () => {
		expect(sharedUrl(params('text=see%20ftp%3A%2F%2Fexample.com'))).toBeNull();
		expect(sharedUrl(params('text=see%20http%3A%2F%2F%5Boops'))).toBeNull();
	});
});

describe('bookmarklet', () => {
	it('sends the current page to /import on this origin', () => {
		const code = bookmarklet('https://sous.example');
		expect(code).toBe('javascript:location.href="https://sous.example/import?url="+encodeURIComponent(location.href)');
		const location = { href: 'https://recipes.example/pie?x=1' };
		// eslint-disable-next-line sonarjs/code-eval -- the test runs the bookmarklet code that bookmarklet() builds
		runInNewContext(code, { location, encodeURIComponent });
		expect(location.href).toBe('https://sous.example/import?url=https%3A%2F%2Frecipes.example%2Fpie%3Fx%3D1');
	});
});

describe('photoForm', () => {
	it('names blobs by type and position', () => {
		expect(photoName(new Blob([], { type: 'image/jpeg' }), 0)).toBe('photo-1.jpg');
		expect(photoName(new Blob([], { type: 'image/png' }), 1)).toBe('photo-2.png');
		expect(photoName(new Blob([], { type: 'image/webp' }), 2)).toBe('photo-3.webp');
		expect(photoName(new Blob([], { type: 'image/heic' }), 3)).toBe('photo-4.heic');
		expect(photoName(new Blob([]), 4)).toBe('photo-5.jpg');
	});

	it('puts every photo under "photos", keeping file names', () => {
		const form = photoForm([new File(['a'], 'page.png', { type: 'image/png' }), new Blob(['b'], { type: 'image/jpeg' })], '');
		const files = form.getAll('photos') as File[];
		expect(files.map((file) => file.name)).toEqual(['page.png', 'photo-2.jpg']);
		expect(form.has('note')).toBe(false);
	});

	it('names a file without a name by position', () => {
		const form = photoForm([new File(['a'], '', { type: 'image/png' })], '');
		expect((form.get('photos') as File).name).toBe('photo-1.png');
	});

	it('adds a trimmed note, cut to the limit', () => {
		expect(photoForm([], '  serves 4 ').get('note')).toBe('serves 4');
		expect(photoForm([], ' '.repeat(3)).has('note')).toBe(false);
		const long = 'x'.repeat(MAX_NOTE_LENGTH + 5);
		expect(photoForm([], long).get('note')).toHaveLength(MAX_NOTE_LENGTH);
	});
});

describe('didStoreDraft', () => {
	it('stores the draft as JSON under the draft key', () => {
		const storage = { setItem: vi.fn() };
		expect(didStoreDraft(storage, draft)).toBe(true);
		expect(storage.setItem).toHaveBeenCalledWith('sous:import-draft', JSON.stringify(draft));
	});

	it('reports when there is no storage or it refuses', () => {
		expect(didStoreDraft(undefined, draft)).toBe(false);
		const full = {
			setItem: () => {
				throw new Error('QuotaExceededError');
			}
		};
		expect(didStoreDraft(full, draft)).toBe(false);
	});
});

class AbortError extends Error {
	override name = 'AbortError';
}

describe('errors', () => {
	it('recognizes aborts', () => {
		expect(isAbort(new DOMException('stop', 'AbortError'))).toBe(true);
		expect(isAbort(new AbortError('x'))).toBe(true);
		expect(isAbort(new Error('x'))).toBe(false);
		expect(isAbort('AbortError')).toBe(false);
	});

	it('titles errors by status', () => {
		expect(importErrorTitle(new ApiError('x', 422))).toBe('That doesn’t look like a recipe');
		expect(importErrorTitle(new ApiError('x', 501))).toBe('AI import isn’t set up');
		expect(importErrorTitle(new ApiError('x', 502))).toBe('The site or the AI model didn’t answer properly');
		expect(importErrorTitle(new ApiError('x', 504))).toBe('The site or the AI model didn’t answer properly');
		expect(importErrorTitle(new ApiError('x', 413))).toBe('That’s too large to import');
		expect(importErrorTitle(new ApiError('x', 400))).toBe('Couldn’t import that');
		expect(importErrorTitle(new TypeError('Failed to fetch'))).toBe('Couldn’t reach Sous');
	});
});

it('counts photos', () => {
	expect(photoCountText(0)).toBe('No photos chosen');
	expect(photoCountText(3)).toBe('3 of 8 photos');
});

it('passes the abort signal to fetch', async () => {
	const fetch = vi.fn(async () => new Response('{}'));
	vi.stubGlobal('fetch', fetch);
	const { signal } = new AbortController();
	await withSignal(signal)('/api/import', { method: 'POST', body: 'x' });
	expect(fetch).toHaveBeenCalledWith('/api/import', { method: 'POST', body: 'x', signal });
});

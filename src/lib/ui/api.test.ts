import { describe, expect, it, vi } from 'vitest';
import { api, ApiError, errorMessage, recipeUrl } from './api';

function fakeFetch(status: number, body: string | null, contentType = 'application/json') {
	return vi.fn(async () => new Response(body, { status, headers: { 'content-type': contentType } }));
}

describe('api', () => {
	it('sends JSON and reads JSON', async () => {
		const fetch = fakeFetch(200, '{"ok":true}');
		expect(await api('/api/x', { json: { a: 1 }, fetch })).toEqual({ ok: true });
		const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('/api/x');
		expect(init.method).toBe('POST');
		expect(init.body).toBe('{"a":1}');
		expect(init.headers).toEqual({ accept: 'application/json', 'content-type': 'application/json' });
	});

	it('uses GET without a body and keeps an explicit method', async () => {
		const fetch = fakeFetch(200, '[]');
		await api('/a', { fetch });
		expect((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].method).toBe('GET');
		await api('/a', { method: 'PUT', body: 'raw', headers: { 'content-type': 'image/jpeg' }, fetch });
		const init = (fetch.mock.calls[1] as unknown as [string, RequestInit])[1];
		expect(init).toMatchObject({ method: 'PUT', body: 'raw', headers: { accept: 'application/json', 'content-type': 'image/jpeg' } });
		await api('/a', { body: 'raw', fetch });
		expect((fetch.mock.calls[2] as unknown as [string, RequestInit])[1].method).toBe('POST');
	});

	it('returns nothing for 204', async () => {
		expect(await api('/a', { method: 'DELETE', fetch: fakeFetch(204, null) })).toBeUndefined();
	});

	it('throws the server message', async () => {
		const error = await api('/a', { fetch: fakeFetch(409, '{"message":"Already exists"}') }).catch((error_) => error_);
		expect(error).toBeInstanceOf(ApiError);
		expect(error).toMatchObject({ message: 'Already exists', status: 409, name: 'ApiError' });
		await expect(api('/a', { fetch: fakeFetch(500, 'oops', 'text/plain') })).rejects.toThrow('Request failed (500)');
		await expect(api('/a', { fetch: fakeFetch(400, '{"message":""}') })).rejects.toThrow('Request failed (400)');
		await expect(api('/a', { fetch: fakeFetch(400, '{"message":3}') })).rejects.toThrow('Request failed (400)');
	});

	it('explains a network failure, depending on whether the browser is offline', async () => {
		const down = vi.fn(async () => {
			throw new TypeError('Failed to fetch');
		});
		vi.stubGlobal('navigator', { onLine: false });
		try {
			const error = await api('/a', { json: {}, fetch: down }).catch((error_) => error_);
			expect(error).toBeInstanceOf(ApiError);
			expect(error).toMatchObject({ message: 'You’re offline. Reconnect and try again.', status: 0 });
			vi.stubGlobal('navigator', { onLine: true });
			await expect(api('/a', { fetch: down })).rejects.toThrow(
				'Couldn’t reach Sous. Check your connection, or reload the page to sign in again.'
			);
			vi.stubGlobal('navigator', undefined);
			await expect(api('/a', { fetch: down })).rejects.toThrow('Couldn’t reach Sous');
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('passes other failures on, like an aborted request', async () => {
		const abort = new DOMException('The operation was aborted.', 'AbortError');
		await expect(
			api('/a', {
				fetch: vi.fn(async () => {
					throw abort;
				})
			})
		).rejects.toBe(abort);
	});

	it('uses the global fetch by default', async () => {
		const original = fetch;
		globalThis.fetch = fakeFetch(200, '1');
		try {
			expect(await api('/a')).toBe(1);
		} finally {
			globalThis.fetch = original;
		}
	});
});

describe('helpers', () => {
	it('describes errors', () => {
		expect(errorMessage(new Error('x'))).toBe('x');
		expect(errorMessage('y')).toBe('y');
	});
	it('builds recipe URLs', () => {
		expect(recipeUrl('Soups/Pea & Ham')).toBe('/recipes/Soups/Pea%20%26%20Ham');
		expect(recipeUrl('A?', '/cook')).toBe('/cook/A%3F');
	});
});

import { describe, expect, it, vi } from 'vitest';
import { MAX_RUNTIME_ENTRIES } from './offline';
import { cacheFirst, networkFirst, remember, type RuntimeCache, type WorkerEnvironment } from './offline-worker';

const url = 'https://sous.example/api/recipes/Soup';

class FakeCache implements RuntimeCache {
	entries = new Map<string, Response>();
	async match(request: Request) {
		return this.entries.get(request.url)?.clone();
	}
	async put(request: Request, response: Response) {
		this.entries.set(request.url, response);
	}
	async keys() {
		return this.entries
			.keys()
			.map((key) => new Request(key))
			.toArray();
	}
	async delete(request: Request) {
		return this.entries.delete(request.url);
	}
}

function respond(body: string, { status = 200, type = 'basic', redirected = false } = {}): Response {
	const response = new Response(status === 0 ? null : body, { status: status === 0 ? 200 : status });
	Object.defineProperties(response, { type: { value: type }, redirected: { value: redirected } });
	if (status === 0) Object.defineProperty(response, 'status', { value: 0 });
	return response;
}

function setup(fetch: (request: Request) => Promise<Response>, max = 3) {
	const cache = new FakeCache();
	const work: Promise<unknown>[] = [];
	const env: WorkerEnvironment = {
		fetch: vi.fn(fetch),
		open: async () => cache,
		waitUntil: (promise) => {
			work.push(promise);
		},
		max
	};
	return { cache, env, settle: () => Promise.all(work) };
}

const navigation = (href: string) => ({ url: href, method: 'GET', mode: 'navigate' }) as Request;

describe('remember', () => {
	it('keeps the most recently stored entries and drops the oldest', async () => {
		const cache = new FakeCache();
		for (const name of ['a', 'b', 'c']) await remember(cache, new Request(`${url}/${name}`), new Response(name), 2);
		expect(cache.entries.keys().toArray()).toEqual([`${url}/b`, `${url}/c`]);
		await remember(cache, new Request(`${url}/b`), new Response('b2'), 2);
		expect(cache.entries.keys().toArray()).toEqual([`${url}/c`, `${url}/b`]);
		expect(await cache.entries.get(`${url}/b`)!.text()).toBe('b2');
	});

	it('never evicts the start page', async () => {
		const cache = new FakeCache();
		await remember(cache, new Request('https://sous.example/'), new Response('home'), 2);
		for (const name of ['a', 'b', 'c']) await remember(cache, new Request(`${url}/${name}`), new Response(name), 2);
		expect(cache.entries.keys().toArray()).toEqual(['https://sous.example/', `${url}/b`, `${url}/c`]);
	});
});

describe('networkFirst', () => {
	it('returns a fresh 200 and saves a copy', async () => {
		const { cache, env, settle } = setup(async () => respond('fresh'));
		const response = await networkFirst(new Request(url), env);
		expect(await response.text()).toBe('fresh');
		await settle();
		expect(await cache.entries.get(url)!.text()).toBe('fresh');
	});

	it('fetches API requests without following redirects', async () => {
		const { env } = setup(async () => respond('fresh'));
		await networkFirst(new Request(url), env);
		const sent = vi.mocked(env.fetch).mock.calls.at(0)![0];
		expect(sent.redirect).toBe('manual');
		expect(sent.url).toBe(url);
	});

	it('serves the saved copy when the network is down', async () => {
		const { cache, env } = setup(async () => {
			throw new TypeError('Failed to fetch');
		});
		cache.entries.set(url, new Response('saved'));
		const saved = await networkFirst(new Request(url), env);
		expect(await saved.text()).toBe('saved');
	});

	it('serves the saved copy when the proxy cannot reach the server, or passes the error on without one', async () => {
		const { cache, env } = setup(async () => respond('Bad gateway', { status: 502 }));
		const missing = await networkFirst(new Request(`${url}/other`), env);
		expect(missing.status).toBe(502);
		cache.entries.set(url, new Response('saved'));
		const saved = await networkFirst(new Request(url), env);
		expect(await saved.text()).toBe('saved');
		expect(cache.entries.size).toBe(1);
	});

	it('passes a sign-in prompt on instead of a saved copy, and does not save it', async () => {
		const { cache, env, settle } = setup(async () => respond('Unauthorized', { status: 401 }));
		cache.entries.set(url, new Response('saved'));
		const response = await networkFirst(new Request(url), env);
		expect(response.status).toBe(401);
		await settle();
		expect(await cache.entries.get(url)!.text()).toBe('saved');
	});

	it('does not save responses that were redirected or are not 200', async () => {
		for (const options of [{ redirected: true }, { status: 404 }, { type: 'cors' }]) {
			const { cache, env, settle } = setup(async () => respond('x', options));
			await networkFirst(new Request(url), env);
			await settle();
			expect(cache.entries.size, JSON.stringify(options)).toBe(0);
		}
	});

	it('lets a navigation follow a redirect to sign in', async () => {
		const redirect = respond('', { status: 0, type: 'opaqueredirect' });
		const { cache, env, settle } = setup(async () => redirect);
		cache.entries.set('https://sous.example/', new Response('saved'));
		const request = navigation('https://sous.example/');
		expect(await networkFirst(request, env)).toBe(redirect);
		expect(env.fetch).toHaveBeenCalledWith(request);
		expect(env.fetch).toHaveBeenCalledTimes(1);
		await settle();
		expect(await cache.entries.get('https://sous.example/')!.text()).toBe('saved');
	});

	it('repeats other requests that were redirected the way the browser would send them', async () => {
		const followed = respond('sign in', { type: 'cors', redirected: true });
		const { cache, env } = setup(async (request) =>
			request.redirect === 'manual' ? respond('', { status: 0, type: 'opaqueredirect' }) : followed
		);
		cache.entries.set(url, new Response('saved'));
		const request = new Request(url);
		expect(await networkFirst(request, env)).toBe(followed);
		expect(env.fetch).toHaveBeenLastCalledWith(request);
		expect(cache.entries.size).toBe(1);
	});

	it('shows an offline page for a page that was never opened', async () => {
		const { env } = setup(async () => {
			throw new TypeError('Failed to fetch');
		});
		const response = await networkFirst(navigation('https://sous.example/plan'), env);
		expect(response.status).toBe(503);
		expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
		const html = await response.text();
		expect(html).toContain('You’re offline');
		expect(html).toContain('No recipes are saved on this device yet.');
		expect(html).toContain('<a href="/">Go to your recipes</a>');
	});

	it('still opens offline after the runtime cache is full', async () => {
		const { cache, env, settle } = setup(async () => respond('home'), MAX_RUNTIME_ENTRIES);
		await networkFirst(navigation('https://sous.example/'), env);
		await settle();
		vi.mocked(env.fetch).mockImplementation(async (request) => respond(`page ${request.url}`));
		for (let index = 0; index < MAX_RUNTIME_ENTRIES; index++)
			await networkFirst(navigation(`https://sous.example/recipes/R${String(index)}`), env);
		await settle();
		expect(cache.entries.size).toBe(MAX_RUNTIME_ENTRIES + 1);

		vi.mocked(env.fetch).mockRejectedValue(new TypeError('Failed to fetch'));
		const home = await networkFirst(navigation('https://sous.example/'), env);
		expect(home.status).toBe(200);
		expect(await home.text()).toBe('home');
	});

	it('links to saved recipes when the start page is not saved', async () => {
		const { cache, env } = setup(async () => {
			throw new TypeError('Failed to fetch');
		});
		cache.entries.set('https://sous.example/recipes/Soup', new Response('soup'));
		cache.entries.set('https://sous.example/recipes/Bread/__data.json', new Response('{}'));
		const response = await networkFirst(navigation('https://sous.example/'), env);
		expect(response.status).toBe(503);
		const html = await response.text();
		expect(html).toContain('<li><a href="/recipes/Soup">Soup</a></li>');
		expect(html).not.toContain('Bread');
		expect(html).not.toContain('href="/"');
	});

	it('fails other requests the way the network did', async () => {
		const failure = new TypeError('Failed to fetch');
		const { env } = setup(async () => {
			throw failure;
		});
		await expect(networkFirst(new Request(url), env)).rejects.toBe(failure);
	});
});

describe('cacheFirst', () => {
	it('uses the cached file, or fetches it', async () => {
		const cache = new FakeCache();
		const fetch = vi.fn(async () => new Response('net'));
		cache.entries.set(url, new Response('cached'));
		const cached = await cacheFirst(new Request(url), cache, fetch);
		expect(await cached.text()).toBe('cached');
		expect(fetch).not.toHaveBeenCalled();
		const fetched = await cacheFirst(new Request(`${url}/x`), cache, fetch);
		expect(await fetched.text()).toBe('net');
	});
});

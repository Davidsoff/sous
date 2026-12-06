import { describe, expect, it, vi } from 'vitest';
import {
	cacheNames,
	cacheStrategy,
	isCacheable,
	isStartPage,
	MAX_RUNTIME_ENTRIES,
	networkErrorMessage,
	OFFLINE_MESSAGE,
	offlinePage,
	overflow,
	precachePaths,
	preferCache,
	type RequestInfo,
	savedPages,
	staleCaches,
	UNREACHABLE_MESSAGE,
	watchOnline
} from './offline';

const origin = 'https://sous.example';
const precached = new Set(['/_app/immutable/entry/start.js', '/manifest.webmanifest']);
const get = (path: string, mode = 'cors', referrer = `${origin}/recipes/Soup`) => ({ method: 'GET', url: `${origin}${path}`, mode, referrer });
const strategy = (request: RequestInfo) => cacheStrategy(request, origin, precached);

describe('cache names', () => {
	it('names the shell and runtime caches after the version', () => {
		expect(cacheNames('123')).toEqual({ shell: 'sous-shell-123', runtime: 'sous-runtime-123' });
	});

	it('finds the caches of earlier versions and leaves others alone', () => {
		const keys = ['sous-shell-1', 'sous-runtime-1', 'sous-shell-2', 'sous-runtime-2', 'other-cache'];
		expect(staleCaches(keys, '2')).toEqual(['sous-shell-1', 'sous-runtime-1']);
		expect(staleCaches([], '2')).toEqual([]);
	});

	it('bounds the runtime cache to about 50 recipes', () => {
		expect(MAX_RUNTIME_ENTRIES).toBe(150);
	});
});

describe('cacheStrategy', () => {
	it('serves the built app shell and static files from the precache', () => {
		expect(strategy(get('/_app/immutable/entry/start.js'))).toBe('precache');
		expect(strategy(get('/manifest.webmanifest'))).toBe('precache');
	});

	it('goes to the network first for pages, page data, recipes and photos', () => {
		expect(strategy(get('/', 'navigate'))).toBe('network-first');
		expect(strategy(get('/recipes/Soup', 'navigate'))).toBe('network-first');
		expect(strategy(get('/recipes/Soup/__data.json?x-sveltekit-invalidated=01'))).toBe('network-first');
		expect(strategy(get('/api/recipes'))).toBe('network-first');
		expect(strategy(get('/api/recipes/Soups/Pea%20Soup'))).toBe('network-first');
		expect(strategy(get('/images/Soup.jpg'))).toBe('network-first');
	});

	it('leaves writes, other sites and other API routes alone', () => {
		expect(strategy({ ...get('/api/recipes'), method: 'POST' })).toBe('none');
		expect(strategy({ ...get('/manifest.webmanifest'), method: 'HEAD' })).toBe('none');
		expect(strategy({ ...get('/'), url: 'https://auth.example/', mode: 'navigate' })).toBe('none');
		expect(strategy({ ...get('/'), url: 'https://auth.example/manifest.webmanifest' })).toBe('none');
		expect(strategy(get('/api/shopping'))).toBe('none');
		expect(strategy(get('/api/recipes-other'))).toBe('none');
		expect(strategy(get('/imagesX/a.jpg'))).toBe('none');
		expect(strategy(get('/_app/version.json'))).toBe('none');
	});

	it('keeps a photo only for a recipe page or cook mode', () => {
		expect(strategy(get('/images/Soup.jpg', 'no-cors', `${origin}/recipes`))).toBe('network-first');
		expect(strategy(get('/images/Soup.jpg', 'no-cors', `${origin}/cook/Soups/Soup?servings=2`))).toBe('network-first');
		expect(strategy(get('/images/Soups/Soup.jpg', 'no-cors', `${origin}/recipes/Soups/Soup`))).toBe('network-first');
	});

	it('leaves photos on the library, the plan and other pages to the HTTP cache', () => {
		for (const referrer of [`${origin}/`, `${origin}/plan/2026-W49`, `${origin}/recipesX`, `${origin}/edit/Soup`, 'https://other.example/recipes/Soup', '', 'about:client']) {
			expect(strategy(get('/images/Soup.jpg', 'no-cors', referrer)), referrer).toBe('none');
		}
		expect(strategy(get('/api/recipes/Soup', 'cors', `${origin}/`))).toBe('network-first');
		expect(strategy(get('/recipes/Soup', 'navigate', `${origin}/`))).toBe('network-first');
	});

	it('never caches sync, import or the health check, even as a page', () => {
		for (const path of ['/api/sync', '/api/import', '/healthz', '/api/import/x', '/healthz/__data.json']) {
			expect(strategy(get(path)), path).toBe('none');
			expect(strategy(get(path, 'navigate')), path).toBe('none');
		}
		expect(strategy(get('/api/syncs', 'navigate'))).toBe('network-first');
	});
});

describe('isCacheable', () => {
	it('keeps only plain same-origin 200 responses', () => {
		expect(isCacheable({ status: 200, type: 'basic', redirected: false })).toBe(true);
		expect(isCacheable({ status: 201, type: 'basic', redirected: false })).toBe(false);
		expect(isCacheable({ status: 401, type: 'basic', redirected: false })).toBe(false);
		expect(isCacheable({ status: 0, type: 'opaqueredirect', redirected: false })).toBe(false);
		expect(isCacheable({ status: 200, type: 'cors', redirected: false })).toBe(false);
		expect(isCacheable({ status: 200, type: 'basic', redirected: true })).toBe(false);
	});
});

describe('preferCache', () => {
	it('falls back to a saved copy when the server is unreachable', () => {
		expect(preferCache(null)).toBe(true);
		for (const status of [502, 503, 504]) expect(preferCache({ status, type: 'basic', redirected: false })).toBe(true);
	});

	it('passes on sign-in prompts and other answers', () => {
		for (const status of [200, 401, 403, 404, 500, 501]) expect(preferCache({ status, type: 'basic', redirected: false })).toBe(false);
	});
});

describe('overflow', () => {
	it('returns the oldest keys past the limit', () => {
		expect(overflow(['a', 'b', 'c', 'd'], 2)).toEqual(['a', 'b']);
		expect(overflow(['a', 'b'], 2)).toEqual([]);
		expect(overflow(['a'], 2)).toEqual([]);
		expect(overflow(['a', 'b'], 0)).toEqual(['a', 'b']);
	});
});

describe('precachePaths', () => {
	it('turns build paths into request paths from the site root', () => {
		expect(precachePaths(['_app/immutable/a.js', '/robots.txt', '//a.js'])).toEqual(['/_app/immutable/a.js', '/robots.txt', '/a.js']);
	});
});

describe('isStartPage', () => {
	it('matches only the start page without a query', () => {
		expect(isStartPage(`${origin}/`)).toBe(true);
		expect(isStartPage(`${origin}/?q=soup`)).toBe(false);
		expect(isStartPage(`${origin}/__data.json`)).toBe(false);
		expect(isStartPage(`${origin}/recipes/Soup`)).toBe(false);
	});
});

describe('savedPages', () => {
	it('lists each saved recipe page once, newest first, with its name', () => {
		const hrefs = [
			`${origin}/recipes/Soup?v=2`,
			`${origin}/recipes/Soup`,
			`${origin}/recipes/Mains/Beef%20stew`,
			`${origin}/recipes/Mains/Beef%20stew/__data.json`,
			`${origin}/recipes/Bread/__data.json`,
			`${origin}/api/recipes/Soup`,
			`${origin}/images/Soup.jpg`,
			`${origin}/recipes`,
			`${origin}/`
		];
		expect(savedPages(hrefs)).toEqual([
			{ href: '/recipes/Mains/Beef%20stew', title: 'Beef stew' },
			{ href: '/recipes/Soup', title: 'Soup' }
		]);
		expect(savedPages([])).toEqual([]);
	});
});

describe('offlinePage', () => {
	it('explains there is no saved copy and links to saved recipes and the library', () => {
		const html = offlinePage('/plan', [
			{ href: '/recipes/Soup', title: 'Soup' },
			{ href: '/recipes/Fish%20%26%20chips', title: 'Fish & <chips> "x" \'y\'' }
		]);
		expect(html).toMatch(/^<!doctype html>/);
		expect(html).toContain('<title>Offline · Sous</title>');
		expect(html).toContain('<h1>You’re offline</h1>');
		expect(html).toContain('<p>There’s no saved copy of this page on this device.</p>');
		expect(html).not.toContain('opened');
		expect(html).toContain('<p>These recipes are saved on this device:</p>\n<ul>\n<li><a href="/recipes/Soup">Soup</a></li>\n');
		expect(html).toContain('<li><a href="/recipes/Fish%20%26%20chips">Fish &#38; &#60;chips&#62; &#34;x&#34; &#39;y&#39;</a></li>\n</ul>');
		expect(html).toContain('</ul>\n<p><a href="/">Go to your recipes</a></p>\n</body>');
	});

	it('does not link the start page to itself, and says when nothing is saved', () => {
		const html = offlinePage('/', []);
		expect(html).not.toContain('href="/"');
		expect(html).not.toContain('<ul>');
		expect(html).toContain('<p>No recipes are saved on this device yet. Open recipes while you’re online to keep them for offline use.</p>\n</body>');
	});
});

describe('networkErrorMessage', () => {
	it('says offline when the browser knows it is, and suggests signing in again otherwise', () => {
		expect(networkErrorMessage(false)).toBe(OFFLINE_MESSAGE);
		expect(networkErrorMessage(true)).toBe(UNREACHABLE_MESSAGE);
		expect(OFFLINE_MESSAGE).toBe('You’re offline. Reconnect and try again.');
		expect(UNREACHABLE_MESSAGE).toBe('Couldn’t reach Sous. Check your connection, or reload the page to sign in again.');
	});
});

describe('watchOnline', () => {
	it('reports the current state, every change, and stops', () => {
		const target = new EventTarget();
		const navigator = { onLine: false };
		const seen: boolean[] = [];
		const stop = watchOnline({ navigator, window: target as unknown as Window }, (online) => seen.push(online));
		expect(seen).toEqual([false]);
		navigator.onLine = true;
		target.dispatchEvent(new Event('online'));
		navigator.onLine = false;
		target.dispatchEvent(new Event('offline'));
		expect(seen).toEqual([false, true, false]);
		stop();
		target.dispatchEvent(new Event('online'));
		target.dispatchEvent(new Event('offline'));
		expect(seen).toEqual([false, true, false]);
	});

	it('listens to the right events', () => {
		const window = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
		watchOnline({ navigator: { onLine: true }, window }, () => {})();
		expect(window.addEventListener.mock.calls.map(([name]) => name)).toEqual(['online', 'offline']);
		expect(window.removeEventListener.mock.calls.map(([name]) => name)).toEqual(['online', 'offline']);
	});
});

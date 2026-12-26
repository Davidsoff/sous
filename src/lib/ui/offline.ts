const CACHE_PREFIX = 'sous-';
// About 75 recipes: a page or its data, the data of cook mode and the recipe JSON each take an entry.
// Photos stay in the HTTP cache (immutable for 1 year), not here.
export const MAX_RUNTIME_ENTRIES = 225;

export type CacheStrategy = 'precache' | 'network-first' | 'none';

export interface RequestInfo {
	method: string;
	url: string;
	mode: string;
}

export interface ResponseInfo {
	status: number;
	type: string;
	redirected: boolean;
}

const NEVER_CACHED = ['/api/sync', '/api/import', '/healthz'];

export function cacheNames(version: string): { shell: string; runtime: string } {
	return { shell: `${CACHE_PREFIX}shell-${version}`, runtime: `${CACHE_PREFIX}runtime-${version}` };
}

// Caches from earlier deploys; caches that aren't Sous's are left alone.
export function staleCaches(keys: readonly string[], version: string): string[] {
	const current = Object.values(cacheNames(version));
	return keys.filter((key) => key.startsWith(CACHE_PREFIX) && !current.includes(key));
}

const DATA_SUFFIX = '/__data.json';

// The one address for the data of cook mode for the recipe of a recipe page or a cook page. It has no servings,
// and without the x-sveltekit-invalidated parameter the answer has the data of the layout and of the page.
export function cookDataUrl(href: string): string | null {
	const { origin, pathname } = new URL(href);
	const recipe = /^\/(?:cook|recipes)\/(?<path>.+)$/v.exec(
		pathname.endsWith(DATA_SUFFIX) ? pathname.slice(0, -DATA_SUFFIX.length) : pathname
	);
	return recipe?.groups?.['path'] === undefined ? null : `${origin}/cook/${recipe.groups['path']}${DATA_SUFFIX}`;
}

export function isCookData(href: string): boolean {
	const { pathname } = new URL(href);
	return pathname.startsWith('/cook/') && pathname.endsWith(DATA_SUFFIX);
}

function isUnder(pathname: string, base: string): boolean {
	return pathname === base || pathname.startsWith(`${base}/`);
}

export function cacheStrategy(request: RequestInfo, origin: string, precached: ReadonlySet<string>): CacheStrategy {
	if (request.method !== 'GET') return 'none';
	const url = new URL(request.url);
	if (url.origin !== origin) return 'none';
	if (precached.has(url.pathname)) return 'precache';
	if (NEVER_CACHED.some((base) => isUnder(url.pathname, base))) return 'none';
	if (request.mode === 'navigate' || url.pathname.endsWith(DATA_SUFFIX)) return 'network-first';
	return isUnder(url.pathname, '/api/recipes') ? 'network-first' : 'none';
}

// Only a plain, same-origin 200 is kept: never a redirect (an expired sign-in) or an error.
export function isCacheable(response: ResponseInfo): boolean {
	return response.status === 200 && response.type === 'basic' && !response.redirected;
}

// When the server can't be reached (or the proxy says so), a saved copy beats an error page.
// A 401 or a redirect to sign in is passed on, so it never hides a needed sign-in.
export function shouldPreferCache(response: ResponseInfo | null): boolean {
	return response === null || response.status === 502 || response.status === 503 || response.status === 504;
}

// The oldest entries past the limit; cache keys come back in the order they were stored.
export function overflow<T>(keys: readonly T[], max: number): T[] {
	return keys.slice(0, Math.max(0, keys.length - max));
}

// The installed app opens at the start page, so eviction never removes it.
export function isStartPage(href: string): boolean {
	const url = new URL(href);
	return url.pathname === '/' && url.search === '';
}

export interface SavedPage {
	href: string;
	title: string;
}

// Recipe pages that a full page load can open from the cache, newest first.
export function savedPages(hrefs: readonly string[]): SavedPage[] {
	const seen = new Set<string>();
	const pages: SavedPage[] = [];
	for (const href of hrefs.toReversed()) {
		const { pathname } = new URL(href);
		if (!pathname.startsWith('/recipes/') || pathname.endsWith(DATA_SUFFIX) || seen.has(pathname)) continue;
		seen.add(pathname);
		const name = pathname.slice(pathname.lastIndexOf('/') + 1);
		pages.push({ href: pathname, title: decodeURIComponent(name) });
	}
	return pages;
}

// The ampersand goes first, so the later entities are not escaped again.
const HTML_ESCAPES = [
	['&', '&#38;'],
	['"', '&#34;'],
	["'", '&#39;'],
	['<', '&#60;'],
	['>', '&#62;']
] as const;

function escapeHtml(text: string): string {
	let escaped = text;
	for (const [character, entity] of HTML_ESCAPES) escaped = escaped.replaceAll(character, () => entity);
	return escaped;
}

function savedItem(page: SavedPage): string {
	return `<li><a href="${escapeHtml(page.href)}">${escapeHtml(page.title)}</a></li>`;
}

export function offlinePage(pathname: string, saved: readonly SavedPage[]): string {
	const list =
		saved.length > 0
			? `<p>These recipes are saved on this device:</p>\n<ul>\n${saved.map((page) => savedItem(page)).join('\n')}\n</ul>`
			: '<p>No recipes are saved on this device yet. Open recipes while you’re online to keep them for offline use.</p>';
	const home = pathname === '/' ? '' : '\n<p><a href="/">Go to your recipes</a></p>';
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Offline · Sous</title>
<style>
:root{color-scheme:light dark;--page:#dce1e2;--text:#000}
@media (prefers-color-scheme:dark){:root{--page:#263034;--text:#fff}}
body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;line-height:1.5;color:var(--text);background:var(--page)}
a{color:inherit}
</style>
</head>
<body>
<h1>You’re offline</h1>
<p>There’s no saved copy of this page on this device.</p>
${list}${home}
</body>
</html>`;
}

const OFFLINE_MESSAGE = 'You’re offline. Reconnect and try again.';
const UNREACHABLE_MESSAGE = 'Couldn’t reach Sous. Check your connection, or reload the page to sign in again.';

export function networkErrorMessage(online: boolean): string {
	return online ? UNREACHABLE_MESSAGE : OFFLINE_MESSAGE;
}

export interface OnlineEnvironment {
	navigator: { readonly onLine: boolean };
	window: {
		addEventListener(type: 'online' | 'offline', listener: () => void): void;
		removeEventListener(type: 'online' | 'offline', listener: () => void): void;
	};
}

// Calls back with the current state right away and on every change; returns a stop function.
export function watchOnline(env: OnlineEnvironment, onChange: (online: boolean) => void): () => void {
	const update = () => {
		onChange(env.navigator.onLine);
	};
	env.window.addEventListener('online', update);
	env.window.addEventListener('offline', update);
	update();
	return () => {
		env.window.removeEventListener('online', update);
		env.window.removeEventListener('offline', update);
	};
}

// Build file paths are relative to the site root; turn them into the pathnames requests use.
export function precachePaths(paths: readonly string[]): string[] {
	return paths.map((path) => `/${path.replace(/^\/+/v, '')}`);
}

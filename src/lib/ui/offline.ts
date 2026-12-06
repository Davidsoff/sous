export const CACHE_PREFIX = 'sous-';
// About 50 recipes: a page or its data, the recipe JSON and its photo each take an entry.
export const MAX_RUNTIME_ENTRIES = 150;

export type CacheStrategy = 'precache' | 'network-first' | 'none';

export interface RequestInfo {
	method: string;
	url: string;
	mode: string;
	referrer: string;
}

export interface ResponseInfo {
	status: number;
	type: string;
	redirected: boolean;
}

const NEVER_CACHED = ['/api/sync', '/api/import', '/healthz'];
const PHOTO_PAGES = ['/recipes', '/cook'];

export function cacheNames(version: string): { shell: string; runtime: string } {
	return { shell: `${CACHE_PREFIX}shell-${version}`, runtime: `${CACHE_PREFIX}runtime-${version}` };
}

// Caches from earlier deploys; caches that aren't Sous's are left alone.
export function staleCaches(keys: readonly string[], version: string): string[] {
	const current = Object.values(cacheNames(version));
	return keys.filter((key) => key.startsWith(CACHE_PREFIX) && !current.includes(key));
}

function under(pathname: string, base: string): boolean {
	return pathname === base || pathname.startsWith(`${base}/`);
}

function photoPage(referrer: string, origin: string): boolean {
	if (!URL.canParse(referrer)) return false;
	const url = new URL(referrer);
	return url.origin === origin && PHOTO_PAGES.some((base) => under(url.pathname, base));
}

export function cacheStrategy(request: RequestInfo, origin: string, precached: ReadonlySet<string>): CacheStrategy {
	if (request.method !== 'GET') return 'none';
	const url = new URL(request.url);
	if (url.origin !== origin) return 'none';
	if (precached.has(url.pathname)) return 'precache';
	if (NEVER_CACHED.some((base) => under(url.pathname, base))) return 'none';
	if (request.mode === 'navigate' || url.pathname.endsWith('/__data.json')) return 'network-first';
	// Thumbnails on other pages would push saved recipes out; the HTTP cache keeps those.
	if (under(url.pathname, '/images')) return photoPage(request.referrer, origin) ? 'network-first' : 'none';
	return under(url.pathname, '/api/recipes') ? 'network-first' : 'none';
}

// Only a plain, same-origin 200 is kept: never a redirect (an expired sign-in) or an error.
export function isCacheable(response: ResponseInfo): boolean {
	return response.status === 200 && response.type === 'basic' && !response.redirected;
}

// When the server can't be reached (or the proxy says so), a saved copy beats an error page.
// A 401 or a redirect to sign in is passed on, so it never hides a needed sign-in.
export function preferCache(response: ResponseInfo | null): boolean {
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
	const pages = new Map<string, SavedPage>();
	for (const href of [...hrefs].reverse()) {
		const { pathname } = new URL(href);
		if (!pathname.startsWith('/recipes/') || pathname.endsWith('/__data.json') || pages.has(pathname)) continue;
		pages.set(pathname, { href: pathname, title: decodeURIComponent(pathname.slice(pathname.lastIndexOf('/') + 1)) });
	}
	return [...pages.values()];
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function offlinePage(pathname: string, saved: readonly SavedPage[]): string {
	const list = saved.length
		? `<p>These recipes are saved on this device:</p>\n<ul>\n${saved.map((page) => `<li><a href="${escapeHtml(page.href)}">${escapeHtml(page.title)}</a></li>`).join('\n')}\n</ul>`
		: '<p>No recipes are saved on this device yet. Open recipes while you’re online to keep them for offline use.</p>';
	const home = pathname === '/' ? '' : '\n<p><a href="/">Go to your recipes</a></p>';
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Offline · Sous</title>
<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;line-height:1.5;color:#2b2019;background:#fbf6ee}a{color:#a8401c}</style>
</head>
<body>
<h1>You’re offline</h1>
<p>There’s no saved copy of this page on this device.</p>
${list}${home}
</body>
</html>`;
}

export const OFFLINE_MESSAGE = 'You’re offline. Reconnect and try again.';
export const UNREACHABLE_MESSAGE = 'Couldn’t reach Sous. Check your connection, or reload the page to sign in again.';

export function networkErrorMessage(online: boolean): string {
	return online ? UNREACHABLE_MESSAGE : OFFLINE_MESSAGE;
}

export interface OnlineEnv {
	navigator: { readonly onLine: boolean };
	window: {
		addEventListener(type: 'online' | 'offline', listener: () => void): void;
		removeEventListener(type: 'online' | 'offline', listener: () => void): void;
	};
}

// Calls back with the current state right away and on every change; returns a stop function.
export function watchOnline(env: OnlineEnv, onChange: (online: boolean) => void): () => void {
	const update = () => onChange(env.navigator.onLine);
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
	return paths.map((path) => `/${path.replace(/^\/+/, '')}`);
}

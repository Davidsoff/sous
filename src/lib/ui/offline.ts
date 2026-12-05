export const CACHE_PREFIX = 'sous-';
// About 50 recipes: a page or its data, the recipe JSON and its photo each take an entry.
export const MAX_RUNTIME_ENTRIES = 150;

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
const NETWORK_FIRST = ['/api/recipes', '/images'];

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

export function cacheStrategy(request: RequestInfo, origin: string, precached: ReadonlySet<string>): CacheStrategy {
	if (request.method !== 'GET') return 'none';
	const url = new URL(request.url);
	if (url.origin !== origin) return 'none';
	if (precached.has(url.pathname)) return 'precache';
	if (NEVER_CACHED.some((base) => under(url.pathname, base))) return 'none';
	if (request.mode === 'navigate' || url.pathname.endsWith('/__data.json')) return 'network-first';
	return NETWORK_FIRST.some((base) => under(url.pathname, base)) ? 'network-first' : 'none';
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

export function offlinePage(): string {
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
<p>This page hasn’t been opened on this device yet, so there’s no saved copy. Recipes you opened recently still work.</p>
<p><a href="/">Go to your recipes</a></p>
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

// Build file paths are relative to the base path; turn them into the pathnames requests use.
export function precachePaths(base: string, paths: readonly string[]): string[] {
	return paths.map((path) => `${base}/${path.replace(/^\/+/, '')}`);
}

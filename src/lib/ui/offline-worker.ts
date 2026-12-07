import { isCacheable, isStartPage, offlinePage, overflow, shouldPreferCache, savedPages } from './offline';

export interface RuntimeCache {
	match(request: Request): Promise<Response | undefined>;
	put(request: Request, response: Response): Promise<void>;
	keys(): Promise<readonly Request[]>;
	delete(request: Request): Promise<boolean>;
}

export interface WorkerEnvironment {
	fetch: (request: Request) => Promise<Response>;
	open: () => Promise<RuntimeCache>;
	waitUntil: (work: Promise<unknown>) => void;
	max: number;
}

export async function remember(cache: RuntimeCache, request: Request, response: Response, max: number): Promise<void> {
	// Deleting first moves a refreshed entry to the end, so the oldest-opened go first.
	await cache.delete(request);
	await cache.put(request, response);
	const keys = await cache.keys();
	const evictable = keys.filter((key) => !isStartPage(key.url));
	for (const old of overflow(evictable, max)) await cache.delete(old);
}

// Redirects aren't followed here, so a redirect to the sign-in page never looks like being offline.
function fetchUnfollowed(request: Request, env: WorkerEnvironment): Promise<Response> {
	return env.fetch(request.mode === 'navigate' ? request : new Request(request, { redirect: 'manual' }));
}

async function rememberCopy(request: Request, copy: Response, env: WorkerEnvironment): Promise<void> {
	const cache = await env.open();
	await remember(cache, request, copy, env.max);
}

export async function networkFirst(request: Request, env: WorkerEnvironment): Promise<Response> {
	let response: Response | null = null;
	let failure: unknown;
	try {
		response = await fetchUnfollowed(request, env);
	} catch (error) {
		failure = error;
	}
	if (response?.type === 'opaqueredirect') {
		// A navigation follows it itself; other requests get what they'd get without the worker.
		return request.mode === 'navigate' ? response : env.fetch(request);
	}
	if (response && isCacheable(response)) {
		const copy = response.clone();
		env.waitUntil(rememberCopy(request, copy, env));
		return response;
	}
	if (response && !shouldPreferCache(response)) return response;
	const cache = await env.open();
	const cached = await cache.match(request);
	if (cached) return cached;
	if (response) return response;
	if (request.mode === 'navigate') {
		const keys = await cache.keys();
		const { pathname } = new URL(request.url);
		const page = offlinePage(pathname, savedPages(keys.map((key) => key.url)));
		return new Response(page, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
	}
	throw failure;
}

export async function cacheFirst(
	request: Request,
	cache: Pick<RuntimeCache, 'match'>,
	fetch: (request: Request) => Promise<Response>
): Promise<Response> {
	return (await cache.match(request)) ?? fetch(request);
}

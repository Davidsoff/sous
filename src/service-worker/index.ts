import { assets, immutable } from '$app/manifest';
import { version } from '$app/env';
import { cacheNames, cacheStrategy, MAX_RUNTIME_ENTRIES, precachePaths, staleCaches } from '#lib/ui/offline.ts';
import { cacheFirst, networkFirst } from '#lib/ui/offline-worker.ts';

const sw = globalThis as unknown as ServiceWorkerGlobalScope;
const names = cacheNames(version);
const shell = precachePaths([...immutable, ...assets].map((file) => file.path));
const precached = new Set(shell);
// Called through a wrapper: fetch throws "Illegal invocation" as a method of another object.
const send = (request: Request) => fetch(request);

async function install(): Promise<void> {
	const cache = await caches.open(names.shell);
	await cache.addAll(shell);
}

async function activate(): Promise<void> {
	const keys = await caches.keys();
	await Promise.all(staleCaches(keys, version).map((key) => caches.delete(key)));
	await sw.clients.claim();
}

async function fromShell(request: Request): Promise<Response> {
	const cache = await caches.open(names.shell);
	return cacheFirst(request, cache, send);
}

sw.addEventListener('install', (event) => {
	event.waitUntil(install());
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(activate());
});

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	const strategy = cacheStrategy(request, sw.location.origin, precached);
	if (strategy === 'precache') {
		event.respondWith(fromShell(request));
	} else if (strategy === 'network-first') {
		event.respondWith(
			networkFirst(request, {
				fetch: send,
				open: () => caches.open(names.runtime),
				waitUntil: (work) => {
					event.waitUntil(work);
				},
				max: MAX_RUNTIME_ENTRIES
			})
		);
	}
});

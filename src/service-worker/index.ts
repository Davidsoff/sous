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

sw.addEventListener('install', (event) => {
	event.waitUntil(caches.open(names.shell).then((cache) => cache.addAll(shell)));
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(staleCaches(keys, version).map((key) => caches.delete(key))))
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	const strategy = cacheStrategy(request, sw.location.origin, precached);
	if (strategy === 'precache') {
		event.respondWith(caches.open(names.shell).then((cache) => cacheFirst(request, cache, send)));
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

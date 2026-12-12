import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { RecipeStore } from '#lib/server/store.ts';
import { alice, committer, repositoryAt, temporaryDirectory } from '#lib/server/test-helpers.ts';
import { GET } from './+server';

type Event = Parameters<typeof GET>[0];

let root: { dir: string; cleanup: () => void };
let store: RecipeStore;

beforeEach(async () => {
	root = temporaryDirectory();
	store = new RecipeStore(repositoryAt(join(root.dir, 'local'), null), {
		commitDelayMs: 10_000,
		syncDelayMs: 10_000,
		syncIntervalMs: 0,
		appAuthor: committer
	});
	await store.start();
});
afterEach(async () => {
	await store.stop();
	root.cleanup();
});

async function fetchImage(href: string) {
	const url = new URL(href, 'http://sous.test');
	const file = decodeURIComponent(url.pathname.replace(/^\/images\//, ''));
	try {
		return await GET({ locals: { app: { store } }, params: { file }, url } as unknown as Event);
	} catch (error) {
		return error as { status: number };
	}
}

it.each(['JPG', 'PNG', 'WEBP', 'jpg'])('serves the advertised URL of a .%s photo', async (extension) => {
	await store.save('Main dishes/Photo', 'x', alice);
	writeFileSync(join(store.root, `Main dishes/Photo.${extension}`), 'image');
	const image = (await store.get('Main dishes/Photo'))?.summary.image;
	expect(image).toMatch(new RegExp(String.raw`^/images/Main%20dishes/Photo\.${extension}\?v=\d+$`));

	const response = await fetchImage(image!);
	expect(response.status).toBe(200);
	expect(response).toBeInstanceOf(Response);
	const served = response as Response;
	expect(await served.text()).toBe('image');
	expect(served.headers.get('content-type')).toBe(extension === 'WEBP' ? 'image/webp' : extension === 'PNG' ? 'image/png' : 'image/jpeg');
	expect(served.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
});

it('refuses files that are not photos and photos that do not exist', async () => {
	expect((await fetchImage('/images/Photo.cook')).status).toBe(404);
	expect((await fetchImage('/images/Photo.png')).status).toBe(404);
	writeFileSync(join(store.root, 'Photo.png'), 'image');
	const response = (await fetchImage('/images/Photo.png')) as Response;
	expect(response.headers.get('cache-control')).toBe('private, no-cache');
});

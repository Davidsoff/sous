import { expect, it } from 'vitest';
import type { RecipeStore } from '#lib/server/store.ts';
import { call, refusal, storeWith } from '../../test-route';
import { GET } from './+server';

function fetchImage(store: RecipeStore, href: string) {
	const url = new URL(href, 'http://sous.test');
	const file = decodeURIComponent(url.pathname.replace(/^\/images\//v, ''));
	return call(GET, { locals: { app: { store } }, params: { file }, url });
}

it('serves the advertised URL of a photo', async () => {
	const store = await storeWith({ 'Main dishes/Photo.cook': 'x\n', 'Main dishes/Photo.JPG': 'image' });
	const recipe = await store.get('Main dishes/Photo');
	const image = recipe?.summary.image ?? '';
	expect(image).toMatch(/^\/images\/Main%20dishes\/Photo\.JPG\?v=\d+$/v);

	const response = await fetchImage(store, image);
	expect(response.status).toBe(200);
	expect(await response.text()).toBe('image');
	expect(Object.fromEntries(response.headers)).toEqual({
		'content-type': 'image/jpeg',
		'cache-control': 'private, max-age=31536000, immutable',
		'x-content-type-options': 'nosniff'
	});
});

it('refuses a file that is not a photo and a photo that does not exist or that it cannot read, and does not cache a link without a version', async () => {
	const store = await storeWith({ 'Photo.cook': 'x\n', 'Photo.png': 'image' });
	expect(await refusal(fetchImage(store, '/images/Photo.cook'))).toEqual([404, 'Not a photo']);
	expect(await refusal(fetchImage(store, '/images/Missing.png'))).toEqual([404, 'Photo not found']);
	const unreadable = await storeWith({ 'Folder.png/note': 'x' });
	expect(await refusal(fetchImage(unreadable, '/images/Folder.png'))).toEqual([
		500,
		'Folder.png cannot be read: EISDIR: illegal operation on a directory, read'
	]);
	const response = await fetchImage(store, '/images/Photo.png');
	expect(response.headers.get('cache-control')).toBe('private, no-cache');
});

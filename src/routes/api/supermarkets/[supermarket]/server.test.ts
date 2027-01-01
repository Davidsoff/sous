import { expect, it } from 'vitest';
import { openPicnicConnection } from '#lib/server/supermarket/index.ts';
import { EMAIL, fakePicnic, PASSWORD, testSecrets } from '#lib/server/supermarket/test-picnic.ts';
import { jsonOf, jsonRequest, lastCommit, storeWith, user } from '../../../test-route';
import { GET, POST } from './+server';

it('gives the review of a supermarket, and matches a product as the user', async () => {
	const store = await storeWith({ '.shopping-list': 'milk{1%l}\n', 'config/sous.toml': 'supermarkets = ["albert-heijn"]\n' });
	const app = { store, productFile: async () => ({ products: new Map(), problem: null }) };
	expect(await jsonOf(GET, { locals: { app }, params: { supermarket: 'albert-heijn' } })).toMatchObject({
		supermarket: { id: 'albert-heijn', name: 'Albert Heijn' },
		items: [{ key: 'milk' }]
	});
	const request = jsonRequest({ action: 'match', key: 'milk', address: 'https://www.ah.nl/producten/product/wi1/melk' });
	expect(await jsonOf(POST, { locals: { app, user }, params: { supermarket: 'albert-heijn' }, request })).toMatchObject({
		items: [{ key: 'milk', product: { id: '1', name: 'Melk', packSize: null } }]
	});
	expect(await lastCommit(store)).toBe('Alice|Match milk with Melk at Albert Heijn');
});

it('fills the basket at Picnic as the user', async () => {
	const store = await storeWith({ '.shopping-list': 'milk{1%l}\n', 'config/sous.toml': 'supermarkets = ["picnic"]\n' });
	const { open, requests } = fakePicnic({ needsCode: false });
	const picnic = await openPicnicConnection(testSecrets(), open);
	await picnic.connect(EMAIL, PASSWORD);
	const items = [{ key: 'milk', quantities: ['1%l'], optionalQuantities: [], productId: 's1', packCount: 2 }];
	const request = jsonRequest({ action: 'fill', items });
	expect(await jsonOf(POST, { locals: { app: { store, picnic }, user }, params: { supermarket: 'picnic' }, request })).toEqual({
		addedCount: 1,
		problems: [],
		notSentCount: 0
	});
	expect(requests.at(-1)).toBe('add 2 x s1');
	expect(await lastCommit(store)).toBe('Alice|Mark items as in basket');
});

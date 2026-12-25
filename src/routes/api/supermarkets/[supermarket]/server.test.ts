import { expect, it } from 'vitest';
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

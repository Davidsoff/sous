import { expect, it } from 'vitest';
import { jsonOf, jsonRequest, lastCommit, storeWith, user } from '../../test-route';
import { GET, POST } from './+server';

it('reads the pantry and the aisles, and changes them as the user', async () => {
	const store = await storeWith({ 'config/pantry.conf': '[fridge]\nmilk = "1%l"\n', 'config/aisle.conf': '[dairy]\nmilk\n' });
	const locals = { app: { store }, user };
	expect(await jsonOf(GET, { locals })).toMatchObject({
		pantry: { items: [{ name: 'milk', section: 'fridge' }], error: null },
		aisles: { categories: [{ name: 'dairy', items: [['milk']] }] }
	});

	const request = jsonRequest({ action: 'set-aisle', ingredient: 'butter', aisle: 'dairy' });
	expect(await jsonOf(POST, { locals, request })).toMatchObject({
		pantry: { items: [{ name: 'milk' }] },
		aisles: { categories: [{ name: 'dairy', items: [['milk'], ['butter']] }] }
	});
	expect(await lastCommit(store)).toMatch(/^Alice\|/v);
});

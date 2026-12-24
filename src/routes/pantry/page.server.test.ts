import { expect, it } from 'vitest';
import { call, storeWith } from '../test-route';
import { load } from './+page.server';

it('loads the pantry items', async () => {
	const store = await storeWith({
		'config/pantry.conf': '[fridge]\nmilk = { quantity = "1%l", expire = "07.12.2026" }\n\n[cupboard]\nrice = "2%kg"\n'
	});
	expect(await call(load, { locals: { app: { store } } })).toMatchObject({
		pantry: {
			items: [
				{ section: 'fridge', name: 'milk', expire: '07.12.2026' },
				{ section: 'cupboard', name: 'rice' }
			],
			error: null
		}
	});
});

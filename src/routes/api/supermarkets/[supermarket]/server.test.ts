import { expect, it } from 'vitest';
import { jsonOf, storeWith } from '../../../test-route';
import { GET } from './+server';

it('gives the review of a supermarket', async () => {
	const store = await storeWith({ '.shopping-list': 'milk{1%l}\n', 'config/sous.toml': 'supermarkets = ["albert-heijn"]\n' });
	expect(await jsonOf(GET, { locals: { app: { store } }, params: { supermarket: 'albert-heijn' } })).toMatchObject({
		supermarket: { id: 'albert-heijn', name: 'Albert Heijn' },
		items: [{ key: 'milk' }]
	});
});

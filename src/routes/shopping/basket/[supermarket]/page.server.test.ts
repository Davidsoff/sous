import { expect, it } from 'vitest';
import { call, storeWith } from '../../../test-route';
import { load } from './+page.server';

const productFile = async () => ({ products: null, problem: 'No file' });

it('loads the review of a supermarket', async () => {
	const store = await storeWith({ '.shopping-list': 'milk{1%l}\n', 'config/sous.toml': 'supermarkets = ["albert-heijn"]\n' });
	expect(await call(load, { locals: { app: { store, productFile } }, params: { supermarket: 'albert-heijn' } })).toMatchObject({
		review: { supermarket: { id: 'albert-heijn', name: 'Albert Heijn' }, items: [{ key: 'milk' }], proposalProblem: 'No file' }
	});
});

import { expect, it } from 'vitest';
import { load } from './+page.server';
import { call, storeWith } from './test-route';

it('loads every recipe and folder', async () => {
	const store = await storeWith({ 'Mains/Soup.cook': 'Boil @water{}.' });
	expect(await call(load, { locals: { app: { store } } })).toMatchObject({ recipes: [{ path: 'Mains/Soup' }], folders: ['Mains'] });
});

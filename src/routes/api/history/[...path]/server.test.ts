import { expect, it } from 'vitest';
import { jsonOf, storeWith, user } from '../../../test-route';
import { GET } from './+server';

it('lists the history of a recipe and reads an old version', async () => {
	const store = await storeWith({ 'Pasta.cook': 'Boil @water{1%l}.\n' });
	await store.repo.commit('Pasta', user);
	const head = await store.repo.head();
	const locals = { app: { store } };
	const history = { params: { path: 'Pasta' }, url: new URL('http://sous.test/api/history/Pasta'), locals };
	expect(await jsonOf(GET, history)).toEqual({ history: [expect.objectContaining({ hash: head })] });

	const version = { ...history, url: new URL(`http://sous.test/api/history/Pasta?rev=${String(head)}`) };
	expect(await jsonOf(GET, version)).toMatchObject({ text: 'Boil @water{1%l}.\n', parsed: { ingredients: [{ name: 'water' }] } });
});

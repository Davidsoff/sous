import { repositoryOf } from '#lib/server/test-helpers.ts';
import { expect, it } from 'vitest';
import { jsonOf, storeWith, user } from '../../../test-route';
import { GET } from './+server';

it('lists the history of a recipe and reads an old version', async () => {
	const store = await storeWith({});
	await store.save('Pasta', 'Boil @water{1%l}.', user);
	const head = await repositoryOf(store).head();
	const locals = { app: { store } };
	const history = { params: { path: 'Pasta' }, url: new URL('http://sous.test/api/history/Pasta'), locals };
	expect(await jsonOf(GET, history)).toEqual({ history: [expect.objectContaining({ hash: head })] });

	const version = { ...history, url: new URL(`http://sous.test/api/history/Pasta?rev=${String(head)}`) };
	expect(await jsonOf(GET, version)).toMatchObject({ text: 'Boil @water{1%l}.\n', parsed: { ingredients: [{ name: 'water' }] } });
});

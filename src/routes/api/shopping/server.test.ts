import { expect, it } from 'vitest';
import { jsonOf, jsonRequest, lastCommit, storeWith, user } from '../../test-route';
import { GET, POST } from './+server';

it('reads the shopping list, and changes it as the user', async () => {
	const store = await storeWith({ '.shopping-list': 'milk{1%l}\n' });
	const locals = { app: { store }, user };
	expect(await jsonOf(GET, { locals })).toMatchObject({ entries: [{ label: 'milk' }] });

	const request = jsonRequest({ action: 'add-items', items: ['eggs'] });
	expect(await jsonOf(POST, { locals, request })).toMatchObject({ entries: [{ label: 'milk' }, { label: 'eggs' }] });
	expect(await lastCommit(store)).toBe('Alice|Add eggs to the shopping list');
});

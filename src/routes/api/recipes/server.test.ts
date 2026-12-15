import { expect, it } from 'vitest';
import { call, jsonOf, jsonRequest, lastCommit, storeWith, user } from '../../test-route';
import { GET, POST } from './+server';

it('lists the recipes and folders, and creates a recipe as the user', async () => {
	const store = await storeWith({ 'Mains/Pasta.cook': 'Cook @spaghetti{200%g}.\n' });
	const locals = { app: { store }, user };
	expect(await jsonOf(GET, { locals })).toMatchObject({ recipes: [{ path: 'Mains/Pasta' }], folders: ['Mains'] });

	const request = jsonRequest({ text: '---\ntitle: Tomato soup\n---\nBoil @tomatoes{4}.\n', folder: 'Mains' });
	const created = await call(POST, { locals, request });
	expect(created.status).toBe(201);
	expect(await created.json()).toMatchObject({ path: 'Mains/Tomato soup', title: 'Tomato soup' });
	expect(await lastCommit(store)).toBe('Alice|Add Mains/Tomato soup');
});

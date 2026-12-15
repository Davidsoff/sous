import { expect, it } from 'vitest';
import { call, jsonOf, jsonRequest, lastCommit, refusal, storeWith, user } from '../../../test-route';
import { DELETE, GET, PUT } from './+server';

const locals = async () => ({ app: { store: await storeWith({ 'Mains/Pasta.cook': 'Cook @spaghetti{200%g}.\n' }) }, user });

it('reads a recipe, and answers 404 for a recipe that does not exist', async () => {
	const event = { locals: await locals(), params: { path: 'Mains/Pasta' } };
	expect(await jsonOf(GET, event)).toMatchObject({
		text: 'Cook @spaghetti{200%g}.\n',
		parsed: { ingredients: [{ name: 'spaghetti' }] },
		summary: { path: 'Mains/Pasta' }
	});
	expect(await refusal(call(GET, { ...event, params: { path: 'Nope' } }))).toEqual([404, 'Nope does not exist']);
});

it('renames a recipe and deletes it as the user', async () => {
	const event = { locals: await locals(), params: { path: 'Mains/Pasta' } };
	const { store } = event.locals.app;
	const request = jsonRequest({ text: 'Cook @penne{200%g}.', path: 'Mains/Penne' }, 'PUT');
	expect(await jsonOf(PUT, { ...event, request })).toMatchObject({ path: 'Mains/Penne' });
	expect(await lastCommit(store)).toBe('Alice|Rename Mains/Penne');

	const deleted = await call(DELETE, { ...event, params: { path: 'Mains/Penne' } });
	expect(deleted.status).toBe(204);
	expect(deleted.body).toBeNull();
	expect(await store.get('Mains/Penne')).toBeNull();
	expect(await lastCommit(store)).toBe('Alice|Delete Mains/Penne');
});

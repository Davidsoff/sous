import { expect, it } from 'vitest';
import { jsonOf, jsonRequest, lastCommit, storeWith, user } from '../../test-route';
import { GET, POST } from './+server';

it('reads the household settings and sets pantry subtraction as the user', async () => {
	const store = await storeWith({ 'Soup.cook': 'Boil @water.\n' });
	const locals = { app: { store }, user };
	expect(await jsonOf(GET, { locals })).toEqual({
		household: { settings: { pantrySubtraction: 'show', supermarkets: [], preferOrganic: false }, error: null }
	});

	const request = jsonRequest({ action: 'set-pantry-subtraction', mode: 'subtract' });
	expect(await jsonOf(POST, { locals, request })).toEqual({
		household: { settings: { pantrySubtraction: 'subtract', supermarkets: [], preferOrganic: false }, error: null }
	});
	expect(await lastCommit(store)).toBe('Alice|Turn on pantry subtraction');
});

import { expect, it } from 'vitest';
import { PASSWORD, EMAIL, testPicnic } from '#lib/server/supermarket/test-picnic.ts';
import { jsonOf, jsonRequest, lastCommit, storeWith, user } from '../../test-route';
import { GET, POST } from './+server';

it('reads the household settings and sets pantry subtraction as the user', async () => {
	const store = await storeWith({ 'Soup.cook': 'Boil @water.\n' });
	const locals = { app: { store, picnic: await testPicnic() }, user };
	const picnic = { state: 'disconnected', problem: null, blockedUntil: null };
	expect(await jsonOf(GET, { locals })).toEqual({
		household: { settings: { pantrySubtraction: 'show', supermarkets: [], preferOrganic: false }, error: null },
		picnic
	});

	const request = jsonRequest({ action: 'set-pantry-subtraction', mode: 'subtract' });
	expect(await jsonOf(POST, { locals, request })).toEqual({
		household: { settings: { pantrySubtraction: 'subtract', supermarkets: [], preferOrganic: false }, error: null },
		picnic
	});
	expect(await lastCommit(store)).toBe('Alice|Turn on pantry subtraction');
});

it('connects Picnic, and answers with the state only', async () => {
	const store = await storeWith({ 'config/sous.toml': 'supermarkets = ["picnic"]\n' });
	const locals = { app: { store, picnic: await testPicnic() }, user };
	const request = jsonRequest({ action: 'connect-picnic', email: EMAIL, password: PASSWORD });
	expect(await jsonOf(POST, { locals, request })).toEqual({
		household: { settings: { pantrySubtraction: 'show', supermarkets: ['picnic'], preferOrganic: false }, error: null },
		picnic: { state: 'code-sent', problem: null, blockedUntil: null }
	});
});

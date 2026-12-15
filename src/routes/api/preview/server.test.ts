import { expect, it } from 'vitest';
import { jsonOf, jsonRequest } from '../../test-route';
import { POST } from './+server';

it('parses the recipe text, also when it is empty', async () => {
	expect(await jsonOf(POST, { request: jsonRequest({ text: 'Boil @water{1%l}.' }) })).toMatchObject({ ingredients: [{ name: 'water' }] });
	expect(await jsonOf(POST, { request: jsonRequest({ text: '' }) })).toMatchObject({ ingredients: [] });
});

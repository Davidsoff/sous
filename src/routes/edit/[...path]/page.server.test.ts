import { expect, it } from 'vitest';
import { call } from '../../test-route';
import { load } from './+page.server';

it('loads the recipe, the folders and the photo limit', async () => {
	const recipe = { text: 'Boil @water{}.', parsed: { meta: { title: 'Soup' } }, summary: { path: 'Mains/Soup', title: 'Soup' } };
	const store = { get: async () => recipe, folders: () => ['Mains'] };
	const event = { locals: { app: { store, config: { maxImageBytes: 2048 } } }, params: { path: 'Mains/Soup' } };
	expect(await call(load, event)).toEqual({ ...recipe, path: 'Mains/Soup', folders: ['Mains'], maxImageBytes: 2048 });
});

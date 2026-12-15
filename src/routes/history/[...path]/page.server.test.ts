import { expect, it, vi } from 'vitest';
import { call } from '../../test-route';
import { load } from './+page.server';

it('loads the recipe and its versions', async () => {
	const entry = { hash: 'abc1234def', author: 'Ada', email: 'ada@example.com', date: '2026-12-01T09:00:00Z', message: 'Update Mains/Soup' };
	const recipe = { text: 'Boil @water{}.', parsed: { meta: { title: 'Soup' } }, summary: { path: 'Mains/Soup', title: 'Tomato soup' } };
	const store = { get: async () => recipe, history: vi.fn(async () => [entry]) };
	expect(await call(load, { locals: { app: { store } }, params: { path: 'Mains/Soup' } })).toEqual({
		path: 'Mains/Soup',
		title: 'Tomato soup',
		text: 'Boil @water{}.',
		history: [entry]
	});
	expect(store.history).toHaveBeenCalledWith('Mains/Soup');
});

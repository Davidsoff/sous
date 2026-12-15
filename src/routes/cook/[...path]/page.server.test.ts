import { expect, it } from 'vitest';
import { call } from '../../test-route';
import { load } from './+page.server';

const recipe = { text: 'Boil @water{}.', parsed: { meta: { title: 'Soup' } }, summary: { path: 'Mains/Soup', title: 'Soup' } };

function event(search: string) {
	return {
		locals: { app: { store: { get: async () => recipe } } },
		params: { path: 'Mains/Soup' },
		url: new URL(`http://x/cook/Mains/Soup${search}`)
	};
}

it('loads the recipe with the servings asked for in the link', async () => {
	expect(await call(load, event('?servings=6'))).toEqual({
		path: 'Mains/Soup',
		parsed: recipe.parsed,
		summary: recipe.summary,
		servings: 6
	});
	expect(await call(load, event('?servings=lots'))).toMatchObject({ servings: null });
});

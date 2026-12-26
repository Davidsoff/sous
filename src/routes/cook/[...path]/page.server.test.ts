import { expect, it } from 'vitest';
import { call } from '../../test-route';
import { load as loadPage } from './+page';
import { load } from './+page.server';

const recipe = { text: 'Boil @water{}.', parsed: { meta: { title: 'Soup' } }, summary: { path: 'Mains/Soup', title: 'Soup' } };

async function pageData(search: string) {
	const data = await call(load, { locals: { app: { store: { get: async () => recipe } } }, params: { path: 'Mains/Soup' } });
	return call(loadPage, { data, url: new URL(`http://x/cook/Mains/Soup${search}`) });
}

it('loads the recipe with the servings asked for in the link', async () => {
	expect(await pageData('?servings=6')).toEqual({
		path: 'Mains/Soup',
		parsed: recipe.parsed,
		summary: recipe.summary,
		servings: 6
	});
	expect(await pageData('?servings=lots')).toMatchObject({ servings: null });
});

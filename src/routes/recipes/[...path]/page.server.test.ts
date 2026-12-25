import { expect, it } from 'vitest';
import { call, storeWith } from '../../test-route';
import { load } from './+page.server';

it('loads the recipe with the servings asked for in the link', async () => {
	const store = await storeWith({ 'Mains/Soup.cook': 'Boil @water{}.' });
	const event = (search: string) => {
		return {
			locals: { app: { store } },
			params: { path: 'Mains/Soup' },
			url: new URL(`http://x/recipes/Mains/Soup${search}`)
		};
	};
	expect(await call(load, event('?servings=6'))).toMatchObject({
		path: 'Mains/Soup',
		text: 'Boil @water{}.',
		parsed: { sections: [{}] },
		summary: { path: 'Mains/Soup', title: 'Soup' },
		servings: 6
	});
	expect(await call(load, event('?servings=lots'))).toMatchObject({ servings: null });
});

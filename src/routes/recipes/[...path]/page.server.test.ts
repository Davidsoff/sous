import { describe, expect, it } from 'vitest';
import { load } from './+page.server';

type Event = Parameters<typeof load>[0];

const recipe = { text: 'Boil @water{}.', parsed: { meta: { title: 'Soup' } }, summary: { path: 'Mains/Soup', title: 'Soup' } };

function event(path: string, search = '') {
	const store = { get: async (p: string) => (p === 'Mains/Soup' ? recipe : null) };
	return { locals: { app: { store } }, params: { path }, url: new URL(`http://x/recipes/${path}${search}`) } as unknown as Event;
}

describe('recipe page load', () => {
	it('loads the recipe with the servings asked for in the link', async () => {
		expect(await load(event('Mains/Soup', '?servings=6'))).toEqual({
			path: 'Mains/Soup',
			text: recipe.text,
			parsed: recipe.parsed,
			summary: recipe.summary,
			servings: 6
		});
		expect(await load(event('Mains/Soup', '?servings=lots'))).toMatchObject({ servings: null });
	});

	it('answers 404 for a recipe that does not exist', async () => {
		await expect(load(event('Nope'))).rejects.toMatchObject({ status: 404, body: { message: 'Nope does not exist' } });
	});
});

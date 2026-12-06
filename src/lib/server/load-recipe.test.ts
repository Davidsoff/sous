import { describe, expect, it } from 'vitest';
import { loadRecipe } from './load-recipe';

const recipe = { text: 'Boil @water{}.', parsed: { meta: { title: 'Soup' } }, summary: { path: 'Mains/Soup', title: 'Soup' } };
const store = { get: async (path: string) => (path === 'Mains/Soup' ? recipe : null) } as unknown as Parameters<typeof loadRecipe>[0];

describe('loadRecipe', () => {
	it('returns the recipe at the path', async () => {
		expect(await loadRecipe(store, 'Mains/Soup')).toBe(recipe);
	});

	it('answers 404 for a recipe that does not exist', async () => {
		await expect(loadRecipe(store, 'Nope')).rejects.toMatchObject({ status: 404, body: { message: 'Nope does not exist' } });
	});
});

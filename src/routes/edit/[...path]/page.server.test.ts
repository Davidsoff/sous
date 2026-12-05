import { describe, expect, it } from 'vitest';
import { load } from './+page.server';

type Event = Parameters<typeof load>[0];

const recipe = { text: 'Boil @water{}.', parsed: { meta: { title: 'Soup' } }, summary: { path: 'Mains/Soup', title: 'Soup' } };

function event(path: string) {
	const store = { get: async (p: string) => (p === 'Mains/Soup' ? recipe : null), folders: () => ['Mains'] };
	return { locals: { app: { store, config: { maxImageBytes: 2048 } } }, params: { path } } as unknown as Event;
}

describe('edit page load', () => {
	it('loads the recipe, the folders and the photo limit', async () => {
		expect(await load(event('Mains/Soup'))).toEqual({
			path: 'Mains/Soup',
			text: recipe.text,
			parsed: recipe.parsed,
			summary: recipe.summary,
			folders: ['Mains'],
			maxImageBytes: 2048
		});
	});

	it('answers 404 for a recipe that does not exist', async () => {
		await expect(load(event('Nope'))).rejects.toMatchObject({ status: 404, body: { message: 'Nope does not exist' } });
	});
});

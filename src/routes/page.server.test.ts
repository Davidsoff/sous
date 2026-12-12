import { expect, it } from 'vitest';
import { load } from './+page.server';

it('loads every recipe and folder from the store', async () => {
	const recipes = [{ path: 'Soup', title: 'Soup' }];
	const locals = { app: { store: { list: () => recipes, folders: () => ['Mains', 'Mains/Pasta'] } } };
	expect(await load({ locals } as unknown as Parameters<typeof load>[0])).toEqual({ recipes, folders: ['Mains', 'Mains/Pasta'] });
});

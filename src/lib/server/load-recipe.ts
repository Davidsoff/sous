import { error } from '@sveltejs/kit';
import type { RecipeStore } from './store';

export async function loadRecipe(store: Pick<RecipeStore, 'get'>, path: string) {
	const recipe = await store.get(path);
	if (!recipe) error(404, `${path} does not exist`);
	return recipe;
}

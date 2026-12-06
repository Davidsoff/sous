import { loadRecipe } from '#lib/server/load-recipe.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const { store } = locals.app;
	const recipe = await loadRecipe(store, params.path);
	return {
		path: recipe.summary.path,
		title: recipe.summary.title,
		text: recipe.text,
		history: await store.history(recipe.summary.path)
	};
};

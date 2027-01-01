import { loadRecipe } from '#lib/server/load-recipe.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const recipe = await loadRecipe(locals.app.store, params.path);
	return {
		path: recipe.summary.path,
		parsed: recipe.parsed,
		summary: recipe.summary
	};
};

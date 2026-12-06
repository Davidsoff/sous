import { loadRecipe } from '#lib/server/load-recipe.ts';
import { parseServings } from '#lib/ui/recipe-page.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const recipe = await loadRecipe(locals.app.store, params.path);
	return {
		path: recipe.summary.path,
		text: recipe.text,
		parsed: recipe.parsed,
		summary: recipe.summary,
		servings: parseServings(url.searchParams.get('servings'))
	};
};

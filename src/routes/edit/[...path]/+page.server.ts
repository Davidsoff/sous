import { loadRecipe } from '#lib/server/load-recipe.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const { config, store } = locals.app;
	const recipe = await loadRecipe(store, params.path);
	return {
		path: recipe.summary.path,
		text: recipe.text,
		parsed: recipe.parsed,
		summary: recipe.summary,
		folders: store.folders(),
		maxImageBytes: config.maxImageBytes
	};
};

import { error } from '@sveltejs/kit';
import { parseServings } from '#lib/ui/recipe-page.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const recipe = await locals.app.store.get(params.path);
	if (!recipe) error(404, `${params.path} does not exist`);
	return {
		path: recipe.summary.path,
		text: recipe.text,
		parsed: recipe.parsed,
		summary: recipe.summary,
		servings: parseServings(url.searchParams.get('servings'))
	};
};

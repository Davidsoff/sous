import { loadRecipe } from '#lib/server/load-recipe.ts';
import { readCurrentWeeks } from '#lib/server/services/plan.ts';
import { localIsoDate } from '#lib/ui/plan.ts';
import { parseServings } from '#lib/ui/recipe-page.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { store, config } = locals.app;
	const recipe = await loadRecipe(store, params.path);
	return {
		path: recipe.summary.path,
		text: recipe.text,
		parsed: recipe.parsed,
		summary: recipe.summary,
		servings: parseServings(url.searchParams.get('servings')),
		currentWeeks: await readCurrentWeeks(store, config.plansDir),
		today: localIsoDate()
	};
};

import { error } from '@sveltejs/kit';
import { readWeek } from '#lib/server/services/plan.ts';
import { isPlanWeek, localIsoDate, type PlanRecipe } from '#lib/ui/plan.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	if (!isPlanWeek(params.week)) error(400, `"${params.week}" is not a week that exists, like 2026-W49`);
	const { store, config } = locals.app;
	const view = await readWeek(store, config.plansDir, params.week);
	const recipes: PlanRecipe[] = store
		.list()
		.map(({ path, title, folder, image, servings, tags, ingredients }) => ({ path, title, folder, image, servings, tags, ingredients }));
	return { view, recipes, today: localIsoDate() };
};

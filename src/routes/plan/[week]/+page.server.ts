import { readWeek } from '#lib/server/services/plan.ts';
import { localIsoDate, type PlanRecipe } from '#lib/ui/plan.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const { store, config } = locals.app;
	const view = await readWeek(store, config.plansDir, params.week);
	const recipes: PlanRecipe[] = store
		.list()
		.map(({ path, title, folder, image, servings, tags, ingredients }) => ({ path, title, folder, image, servings, tags, ingredients }));
	return { view, recipes, today: localIsoDate() };
};

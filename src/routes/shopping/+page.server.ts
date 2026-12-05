import { readAisles } from '#lib/server/services/pantry.ts';
import { shoppingView } from '#lib/server/services/shopping.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { store } = locals.app;
	const [view, aisles] = await Promise.all([shoppingView(store), readAisles(store)]);
	const listed = new Set(view.entries.filter((entry) => entry.kind === 'recipe').map((entry) => entry.path));
	const servings: Record<string, number | null> = {};
	for (const summary of store.list()) {
		if (listed.has(summary.path)) servings[summary.path] = summary.servings;
	}
	return { view, aisles: aisles.categories.map((category) => category.name), servings };
};

import { readAisles } from '#lib/server/services/pantry.ts';
import { shoppingView } from '#lib/server/shopping/index.ts';
import { supermarketChoices } from '#lib/server/supermarket/index.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { store } = locals.app;
	const [view, aisles, supermarkets] = await Promise.all([shoppingView(store), readAisles(store), supermarketChoices(store)]);
	const listed = new Set(view.entries.filter((entry) => entry.kind === 'recipe').map((entry) => entry.path));
	// A Map: in a plain object, the path "__proto__" sets the prototype and stores no entry.
	const servings = new Map<string, number | null>();
	for (const summary of store.list()) {
		if (listed.has(summary.path)) servings.set(summary.path, summary.servings);
	}
	return {
		view,
		aisles: aisles.categories.map((category) => category.name),
		servings,
		supermarkets: supermarkets.filter((choice) => choice.on && choice.hasReview),
		// Also the supermarkets that are off: items can still be in their basket.
		supermarketNames: new Map<string, string>(supermarkets.map(({ id, name }) => [id, name]))
	};
};

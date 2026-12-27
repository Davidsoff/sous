import { readAisles } from '#lib/server/services/pantry.ts';
import { shoppingView } from '#lib/server/shopping/index.ts';
import { supermarketChoices } from '#lib/server/supermarket/index.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { store } = locals.app;
	const [view, aisles, supermarkets] = await Promise.all([shoppingView(store), readAisles(store), supermarketChoices(store)]);
	return {
		view,
		aisles: aisles.categories.map((category) => category.name),
		supermarkets: supermarkets.filter((choice) => choice.on),
		// Also the supermarkets that are off: items can still be in their basket.
		supermarketNames: new Map<string, string>(supermarkets.map(({ id, name }) => [id, name]))
	};
};

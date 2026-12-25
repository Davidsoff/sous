import { basketReview } from '#lib/server/supermarket/index.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const review = await basketReview(locals.app.store, locals.app, params.supermarket);
	return { review };
};

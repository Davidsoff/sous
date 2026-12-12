import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params, url }) => {
	const { store } = locals.app;
	const rev = url.searchParams.get('rev');
	if (rev) {
		const text = await store.revision(params.path, rev);
		return Response.json({ text, parsed: parseRecipe(text) });
	}
	return Response.json({ history: await store.history(params.path) });
};

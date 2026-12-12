import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import { readJson, text } from '#lib/server/input.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const body = await readJson(request);
	return Response.json(parseRecipe(text(body, 'text', { max: 500_000, allowEmpty: true })));
};

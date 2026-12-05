import { json } from '@sveltejs/kit';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import { readJson, text } from '#lib/server/input.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	return json(parseRecipe(text(await readJson(request), 'text', { max: 500_000, allowEmpty: true })));
};

import { json } from '@sveltejs/kit';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import { readJson, text } from '#lib/server/input.ts';
import type { RequestHandler } from './$types';

/** Parses unsaved editor text so the editor can show a live preview. */
export const POST: RequestHandler = async ({ request }) => {
	return json(parseRecipe(text(await readJson(request), 'text', { max: 500_000, allowEmpty: true })));
};

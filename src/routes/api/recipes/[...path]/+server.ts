import { error, json } from '@sveltejs/kit';
import { updateRecipe } from '#lib/server/api/actions.ts';
import { authorOf } from '#lib/server/auth.ts';
import { readJson } from '#lib/server/input.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params }) => {
	const recipe = await locals.app.store.get(params.path);
	if (!recipe) error(404, `${params.path} does not exist`);
	return json(recipe);
};

export const PUT: RequestHandler = async ({ locals, params, request }) => {
	return json(await updateRecipe(locals.app.store, authorOf(locals.user), params.path, await readJson(request)));
};

export const DELETE: RequestHandler = async ({ locals, params }) => {
	await locals.app.store.delete(params.path, authorOf(locals.user));
	return new Response(null, { status: 204 });
};
